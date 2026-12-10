"use client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateForm } from "@/utils/formValidator";
import { useFormState } from "@/hooks/useFormState";
import { useEffect, useMemo, useState } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { WarningDiamondIcon } from "@phosphor-icons/react";
import { PROFESSIONAL_STATUS } from "@/constants/enums";
import { useMutation } from "@/hooks/useMutation";
import AccessLevelSelect from "@/components/common/AccessLevelSelect";
import ServicesPicker from "@/components/team/ServicesPicker";
import WorkingHoursEditor from "@/components/team/WorkingHoursEditor";
import LoginAccessFields, { validateLoginFields } from "@/components/team/LoginAccessFields";
import { can, hoursFromLocation, useTeamData, validateHours } from "@/components/team/team-api";

function Section({ title, description, children }) {
  return (
    <section className="space-y-2 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Adds a professional: profile, location, access level, services, working hours and login access.
 * Services, locations, levels and hours come from /api/professional-portal/team, so the dialog
 * works the same in the owner dashboard, the admin pages and the professional portal.
 */
export default function AddProfessional({
  open,
  setAddProfessionalOpen,
  vendorId,
  locationId,
  vendor,
  roles: rolesProp,
  onRoleAdded,
  onAdded,
  loading: rolesLoading,
  error: rolesError,
}) {
  const formId = "add-professional-form";
  const { data: team } = useTeamData(vendorId);
  const [formErrors, setFormErrors] = useState({});
  const [roleLoading, setRoleLoading] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [openAddProfessionalRole, setAddProfessionalRoleOpen] = useState(false);
  const [addedRoles, setAddedRoles] = useState([]);
  const [serviceIds, setServiceIds] = useState([]);
  const [useBusinessHours, setUseBusinessHours] = useState(true);
  const [hours, setHours] = useState(null);
  const [hourErrors, setHourErrors] = useState({});
  const [login, setLogin] = useState({ loginMethod: "none", password: "", confirmPassword: "" });

  const roles = useMemo(() => {
    const list = [...(rolesProp?.length ? rolesProp : team?.roles || []), ...addedRoles];
    return list.filter((role, index) => list.findIndex((other) => other.id === role.id) === index);
  }, [rolesProp, team, addedRoles]);

  const professionalLimit = Number(
    team?.business?.professionalLimit ??
    vendor?.subscriptionProfessionalLimit ??
    vendor?.billingSummary?.professionalCount ??
    vendor?.plan?.professional ??
    0
  );
  const currentProfessionalCount = Number(
    team?.business?.professionalCount ??
    vendor?.billingSummary?.actualProfessionalCount ??
    vendor?.professionals?.length ??
    0
  );
  const professionalLimitReached =
    professionalLimit > 0 && currentProfessionalCount >= professionalLimit;
  const canSetHours = !team || can(team.viewer, "manageWorkingHours", "modify");

  const {
    formState: professionalForm,
    handleChange: handleProfessionalChange,
    resetForm,
  } = useFormState({
    id: "",
    name: "",
    email: "",
    phone: "",
    role: "",
    status: "ACTIVE",
    accessLevelId: "",
    locationId: locationId || "",
  });

  useEffect(() => {
    if (locationId) {
      handleProfessionalChange({
        target: { name: "locationId", value: locationId },
      });
    }
  }, [locationId]);

  // Default to the business's default location when none was passed in.
  const effectiveLocationId = professionalForm.locationId || team?.locations?.[0]?.id || "";
  const location = team?.locations?.find((item) => item.id === effectiveLocationId);

  // Hours start from the location's business hours; changing location resets them.
  useEffect(() => {
    if (location) setHours(hoursFromLocation(location));
    setServiceIds([]);
  }, [location?.id]);

  const validationRules = {
    name: { required: true, message: "Name is required" },
    email: { required: true, message: "Email is required" },
    phone: { required: true, message: "Phone is required" },
    role: { required: true, message: "Role is required" },
    status: { required: true, message: "Status is required" },
    accessLevelId: { required: true, message: "Access level is required" },
  };

  const {
    mutate: addProfessional,
    loading: addLoading,
    error: addError,
  } = useMutation(`${process.env.NEXT_PUBLIC_API_URL}/api/professionals/create`, { method: "POST" });

  // ── Add new role ──────────────────────────────────────────────────────────
  const handleAddProfessionalRole = async () => {
    if (!newRole.trim()) return;
    try {
      setRoleLoading(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/professional-roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newRole.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to add role");
      }
      const created = await res.json();
      setAddedRoles((current) => [...current, created]);
      handleProfessionalChange({ target: { name: "role", value: created.id } });
      if (onRoleAdded) onRoleAdded(created);
      setAddProfessionalRoleOpen(false);
      setNewRole("");
      toast.success("Role added successfully");
    } catch (err) {
      toast.error(err.message || "Failed to add role");
    } finally {
      setRoleLoading(false);
    }
  };

  // ── Add professional ──────────────────────────────────────────────────────
  const handleAddProfessional = async (e) => {
    e.preventDefault();

    if (professionalLimitReached) {
      toast.error(
        `Professional limit reached. Your subscription allows ${professionalLimit} professional${professionalLimit !== 1 ? "s" : ""}.`
      );
      return;
    }

    const errors = validateForm(professionalForm, validationRules);
    const loginError = validateLoginFields(login);
    if (loginError) errors.password = loginError;
    const customHours = !useBusinessHours && hours;
    const hoursProblems = customHours ? validateHours(hours) : {};
    setHourErrors(hoursProblems);
    if (Object.keys(hoursProblems).length) errors.hours = "Fix the working hours.";
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    try {
      const created = await addProfessional({
        ...professionalForm,
        locationId: effectiveLocationId,
        vendorId,
        serviceIds,
        ...(customHours ? { workingHours: hours } : {}),
        loginMethod: login.loginMethod,
        ...(login.loginMethod === "password" ? { password: login.password, confirmPassword: login.confirmPassword } : {}),
      });
      resetForm();
      setLogin({ loginMethod: "none", password: "", confirmPassword: "" });
      setAddProfessionalOpen(false);
      if (created?.inviteSent === false) {
        toast.warning(`Professional added, but the invitation email couldn't be sent. Resend it from Edit → Login.`);
      } else if (created?.inviteSent) {
        toast.success(`Professional added. Invitation sent to ${created.email}.`);
      } else {
        toast.success("Professional added. Subscription estimate updated.");
      }
      if (onAdded) onAdded(created);
    } catch (err) {
      toast.error(err.message || "Cannot add professional.");
    }
  };

  return (
    <>
      {/* ── Add Professional Dialog ── */}
      <Dialog open={open} onOpenChange={setAddProfessionalOpen}>
        <form id={formId} onSubmit={handleAddProfessional}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[680px]">
            <DialogHeader>
              <DialogTitle>Add Professional</DialogTitle>
            </DialogHeader>

            {addError && (
              <Alert variant="destructive" className="flex items-center gap-2">
                <WarningDiamondIcon size={20} />
                <AlertTitle>{addError}</AlertTitle>
              </Alert>
            )}

            {professionalLimitReached && (
              <Alert variant="destructive" className="flex items-center gap-2">
                <WarningDiamondIcon size={20} />
                <div>
                  <AlertTitle>Professional limit reached</AlertTitle>
                  <AlertDescription>
                    Your subscription allows {professionalLimit} professional{professionalLimit !== 1 ? "s" : ""}.
                    Add an add-on or update your subscription before adding another professional.
                  </AlertDescription>
                </div>
              </Alert>
            )}

            <fieldset disabled={professionalLimitReached} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="name">
                    Professional Name <span className="astrick">*</span>
                  </Label>
                  <Input id="name" name="name" value={professionalForm.name} onChange={handleProfessionalChange} />
                  {formErrors.name && <p className="text-sm text-red-500">{formErrors.name}</p>}
                </div>

                <div>
                  <Label htmlFor="email">
                    Email <span className="astrick">*</span>
                  </Label>
                  <Input id="email" name="email" type="email" value={professionalForm.email} onChange={handleProfessionalChange} />
                  {formErrors.email && <p className="text-sm text-red-500">{formErrors.email}</p>}
                </div>

                <div>
                  <Label htmlFor="phone">
                    Phone <span className="astrick">*</span>
                  </Label>
                  <Input id="phone" name="phone" value={professionalForm.phone} onChange={handleProfessionalChange} />
                  {formErrors.phone && <p className="text-sm text-red-500">{formErrors.phone}</p>}
                </div>

                {/* Role */}
                <div>
                  <Label htmlFor="role">
                    Role <span className="astrick">*</span>
                  </Label>
                  <Select
                    value={professionalForm.role}
                    onValueChange={(value) => {
                      if (value === "__add_new__") {
                        setAddProfessionalRoleOpen(true);
                      } else {
                        handleProfessionalChange({ target: { name: "role", value } });
                      }
                    }}
                  >
                    <SelectTrigger id="role">
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {rolesLoading && <SelectItem value="__loading__" disabled>Loading...</SelectItem>}
                        {rolesError && <SelectItem value="__error__" disabled>Error loading roles</SelectItem>}
                        {roles.map((role) => (
                          <SelectItem key={role.id} value={role.id}>
                            {role.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="__add_new__">+ Add New Role</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {formErrors.role && <p className="text-sm text-red-500">{formErrors.role}</p>}
                </div>

                {/* Status */}
                <div>
                  <Label htmlFor="status">
                    Status <span className="astrick">*</span>
                  </Label>
                  <Select
                    value={professionalForm.status}
                    onValueChange={(value) => handleProfessionalChange({ target: { name: "status", value } })}
                  >
                    <SelectTrigger id="status">
                      <SelectValue placeholder="Select a status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {PROFESSIONAL_STATUS.map((status) => (
                          <SelectItem key={status} value={status}>
                            {status.charAt(0) + status.slice(1).toLowerCase()}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {formErrors.status && <p className="text-sm text-red-500">{formErrors.status}</p>}
                </div>

                {/* Location */}
                <div>
                  <Label htmlFor="locationId">Location <span className="astrick">*</span></Label>
                  <Select
                    value={effectiveLocationId}
                    onValueChange={(value) => handleProfessionalChange({ target: { name: "locationId", value } })}
                  >
                    <SelectTrigger id="locationId">
                      <SelectValue placeholder={team ? "Select a location" : "Loading..."} />
                    </SelectTrigger>
                    <SelectContent>
                      {(team?.locations || []).map((item) => (
                        <SelectItem key={item.id} value={item.id}>{item.name || item.address}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <AccessLevelSelect
                    vendorId={vendorId}
                    value={professionalForm.accessLevelId}
                    onChange={(value) => handleProfessionalChange({ target: { name: "accessLevelId", value } })}
                    error={formErrors.accessLevelId}
                  />
                </div>
              </div>

              <Section title="Services" description="What this professional can be booked for at this location.">
                <ServicesPicker services={team?.services} locationId={effectiveLocationId} value={serviceIds} onChange={setServiceIds} />
              </Section>

              <Section title="Working hours" description="When this professional can be booked.">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="use-business-hours"
                    checked={useBusinessHours}
                    disabled={!canSetHours}
                    onCheckedChange={(checked) => setUseBusinessHours(checked === true)}
                  />
                  <Label htmlFor="use-business-hours" className="font-normal">Same as the location's business hours</Label>
                </div>
                {!useBusinessHours && hours && (
                  <WorkingHoursEditor value={hours} onChange={setHours} errors={hourErrors} idPrefix="add-hours" />
                )}
                {formErrors.hours && <p className="text-sm text-red-500">{formErrors.hours}</p>}
              </Section>

              <Section title="Login access" description="Whether this professional can sign in to see their bookings, schedule and services.">
                <LoginAccessFields value={login} onChange={setLogin} errors={{ password: formErrors.password }} idPrefix="add-login" />
              </Section>
            </fieldset>

            <DialogFooter className="mt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setAddProfessionalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form={formId}
                disabled={addLoading || professionalLimitReached}
              >
                {addLoading ? "Saving..." : login.loginMethod === "invite" ? "Save and send invitation" : "Save"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </form>
      </Dialog>

      {/* ── Add New Role Dialog ── */}
      <Dialog open={openAddProfessionalRole} onOpenChange={setAddProfessionalRoleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New Role</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Enter role name"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddProfessionalRole()}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAddProfessionalRoleOpen(false);
                setNewRole("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleAddProfessionalRole}
              disabled={!newRole.trim() || roleLoading}
            >
              {roleLoading ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
