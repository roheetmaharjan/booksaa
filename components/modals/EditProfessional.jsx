"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PROFESSIONAL_STATUS } from "@/constants/enums";
import { validateForm } from "@/utils/formValidator";
import AccessLevelSelect from "@/components/common/AccessLevelSelect";
import ServicesPicker from "@/components/team/ServicesPicker";
import WorkingHoursPanel from "@/components/team/WorkingHoursPanel";
import TimeOffManager from "@/components/team/TimeOffManager";
import LoginPanel, { LoginStateBadge } from "@/components/team/LoginPanel";
import { can, teamRequest, useTeamData } from "@/components/team/team-api";

const VALIDATION_RULES = {
  name: { required: true, message: "Professional name is required" },
  email: { required: true, message: "Email is required" },
  role: { required: true, message: "Role is required" },
  phone: { required: true, message: "Phone number is required" },
  status: { required: true, message: "Status is required" },
  accessLevelId: { required: true, message: "Access level is required" },
};

function toForm(member, fallbackLocationId) {
  return {
    name: member.name || "",
    email: member.email || "",
    phone: member.phone || "",
    role: member.role?.id ? String(member.role.id) : "",
    status: member.status || "",
    accessLevelId: member.accessLevelId || "",
    locationId: member.locationId || fallbackLocationId || "",
    serviceIds: member.serviceIds || member.services?.map((service) => service.id) || [],
  };
}

/**
 * Edits a professional in tabs: Details (profile, location, level, services), Hours & time off,
 * and Login. Each tab saves on its own. Tabs the viewer can't use are hidden or read-only.
 */
export default function EditProfessional({
  openEdit,
  setEditProfessionalOpen,
  professional,
  vendorId,
  roles: rolesProp,
  locationId,
  onEdited,
}) {
  const { data: team } = useTeamData(vendorId || professional?.vendorId);
  const [member, setMember] = useState(null);
  const [form, setForm] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const viewer = team?.viewer;
  const isSelf = Boolean(viewer?.professionalId && viewer.professionalId === professional?.id);
  const canEdit = !viewer || can(viewer, "manageProfessionals", "modify");
  const canViewHours = !viewer || can(viewer, "manageWorkingHours", "view");
  const canEditHours = !viewer || can(viewer, "manageWorkingHours", "modify");
  const roles = rolesProp?.length ? rolesProp : team?.roles || [];

  const loadMember = async () => {
    const fresh = await teamRequest(`/api/professionals/${professional.id}`);
    setMember(fresh);
    return fresh;
  };

  useEffect(() => {
    if (!professional?.id) return;
    let active = true;
    teamRequest(`/api/professionals/${professional.id}`)
      .then((fresh) => {
        if (!active) return;
        setMember(fresh);
        setForm(toForm(fresh, locationId));
      })
      .catch((error) => active && toast.error(error.message));
    return () => {
      active = false;
    };
  }, [professional?.id, locationId]);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const changeLocation = (nextLocationId) => {
    // Services belong to one location; keep only those at the new one.
    const atLocation = new Set((team?.services || []).filter((service) => service.locationId === nextLocationId).map((service) => service.id));
    set({ locationId: nextLocationId, serviceIds: form.serviceIds.filter((id) => atLocation.has(id)) });
  };

  const handleSave = async (event) => {
    event?.preventDefault();
    const errors = validateForm(form, VALIDATION_RULES);
    setFormErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      await teamRequest(`/api/professionals/${professional.id}`, {
        method: "PATCH",
        body: { ...form, roleId: form.role },
      });
      toast.success("Professional updated successfully");
      await loadMember();
      if (onEdited) await onEdited();
      setEditProfessionalOpen(false);
    } catch (error) {
      toast.error(error.message || "Failed to update professional");
    } finally {
      setSaving(false);
    }
  };

  const handleLoginChanged = async () => {
    await loadMember();
    if (onEdited) await onEdited();
  };

  const locationChanged = member && form && form.locationId !== member.locationId;

  return (
    <Dialog open={openEdit} onOpenChange={setEditProfessionalOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[680px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Edit Professional
            {member && <LoginStateBadge state={member.loginState} />}
          </DialogTitle>
        </DialogHeader>

        {!form ? (
          <div className="flex min-h-40 items-center justify-center"><Loader2 className="size-5 animate-spin" aria-label="Loading professional" /></div>
        ) : (
          <Tabs defaultValue="details">
            <TabsList>
              <TabsTrigger value="details">Details</TabsTrigger>
              {canViewHours && <TabsTrigger value="hours">Hours &amp; time off</TabsTrigger>}
              {canEdit && <TabsTrigger value="login">Login</TabsTrigger>}
            </TabsList>

            <TabsContent value="details">
              <form onSubmit={handleSave}>
                <fieldset disabled={!canEdit} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Label htmlFor="edit-name">Professional Name <span className="astrick">*</span></Label>
                      <Input id="edit-name" value={form.name} onChange={(event) => set({ name: event.target.value })} />
                      {formErrors.name && <p className="text-sm text-red-500">{formErrors.name}</p>}
                    </div>
                    <div>
                      <Label htmlFor="edit-email">Email <span className="astrick">*</span></Label>
                      <Input id="edit-email" type="email" value={form.email} onChange={(event) => set({ email: event.target.value })} />
                      {member?.loginState !== "NONE" && form.email !== member?.email && (
                        <p className="mt-1 text-xs text-amber-700">This also changes the email they sign in with.</p>
                      )}
                      {formErrors.email && <p className="text-sm text-red-500">{formErrors.email}</p>}
                    </div>
                    <div>
                      <Label htmlFor="edit-phone">Phone <span className="astrick">*</span></Label>
                      <Input id="edit-phone" value={form.phone} onChange={(event) => set({ phone: event.target.value })} />
                      {formErrors.phone && <p className="text-sm text-red-500">{formErrors.phone}</p>}
                    </div>
                    <div>
                      <Label htmlFor="edit-role">Role <span className="astrick">*</span></Label>
                      <Select value={form.role} onValueChange={(value) => set({ role: value })}>
                        <SelectTrigger id="edit-role"><SelectValue placeholder="Select a role" /></SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {roles.map((role) => (
                              <SelectItem key={role.id} value={String(role.id)}>{role.name}</SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      {formErrors.role && <p className="text-sm text-red-500">{formErrors.role}</p>}
                    </div>
                    <div>
                      <Label htmlFor="edit-status">Status <span className="astrick">*</span></Label>
                      <Select value={form.status} onValueChange={(value) => set({ status: value })} disabled={isSelf}>
                        <SelectTrigger id="edit-status"><SelectValue placeholder="Select a status" /></SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {PROFESSIONAL_STATUS.map((status) => (
                              <SelectItem key={status} value={status}>{status.charAt(0) + status.slice(1).toLowerCase()}</SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      {formErrors.status && <p className="text-sm text-red-500">{formErrors.status}</p>}
                    </div>
                    <div>
                      <Label htmlFor="edit-location">Location</Label>
                      <Select value={form.locationId} onValueChange={changeLocation}>
                        <SelectTrigger id="edit-location"><SelectValue placeholder={team ? "Select a location" : "Loading..."} /></SelectTrigger>
                        <SelectContent>
                          {(team?.locations || []).map((item) => (
                            <SelectItem key={item.id} value={item.id}>{item.name || item.address}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {locationChanged && <p className="mt-1 text-xs text-amber-700">Services at the old location are removed when you save.</p>}
                    </div>
                    <div>
                      {isSelf ? (
                        <div className="mb-3">
                          <Label>Access Level</Label>
                          <p className="text-sm">{member?.accessLevelRef?.name}</p>
                          <p className="text-xs text-muted-foreground">You can't change your own access level.</p>
                        </div>
                      ) : (
                        <AccessLevelSelect
                          id="edit-accessLevel"
                          vendorId={vendorId || professional.vendorId}
                          value={form.accessLevelId}
                          onChange={(value) => set({ accessLevelId: value })}
                          error={formErrors.accessLevelId}
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-semibold">Services</p>
                    <ServicesPicker services={team?.services} locationId={form.locationId} value={form.serviceIds} onChange={(serviceIds) => set({ serviceIds })} disabled={!canEdit} />
                  </div>
                </fieldset>

                <DialogFooter className="mt-4">
                  <Button type="button" variant="secondary" onClick={() => setEditProfessionalOpen(false)}>Cancel</Button>
                  {canEdit && (
                    <Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
                  )}
                </DialogFooter>
              </form>
            </TabsContent>

            {canViewHours && (
              <TabsContent value="hours" className="space-y-6">
                <div className="space-y-2">
                  <p className="text-sm font-semibold">Weekly working hours</p>
                  <WorkingHoursPanel professionalId={professional.id} canModify={canEditHours} />
                </div>
                <div className="space-y-2 border-t pt-4">
                  <p className="text-sm font-semibold">Time off</p>
                  <TimeOffManager professionalId={professional.id} professionalName={professional.name} canModify={canEditHours} />
                </div>
              </TabsContent>
            )}

            {canEdit && member && (
              <TabsContent value="login">
                <LoginPanel professional={member} onChanged={handleLoginChanged} isSelf={isSelf} />
              </TabsContent>
            )}
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
