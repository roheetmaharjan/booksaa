"use client";

import { useState } from "react";
import { TrashIcon, PencilLineIcon, InfoIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { usePathname } from "next/navigation";
import Loading from "@/components/common/Loading";
import AddProfessional from "@/components/modals/AddProfessional";
import ConfirmAlert from "@/components/common/ConfirmAlert";
import EditProfessional from "@/components/modals/EditProfessional";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UsersRound } from "lucide-react";
import { getAccessLevel } from "@/constants/access-levels";
import { dataTableClass, TableFrame, TableEmptyRow, StatusBadge } from "@/components/common/DataTable";
import { LoginStateBadge } from "@/components/team/LoginPanel";
import { can, teamRequest, useTeamData } from "@/components/team/team-api";

/**
 * The team table with add / edit / delete. Data comes from /api/professional-portal/team, so it
 * works for business owners, platform admins (pass vendorId) and professionals with Team
 * permissions in the portal (vendorId optional). Buttons follow the viewer's permissions.
 */
export default function ProfessionalList({ vendorId, locationId, canManage = false }) {
  const [openAddProfessional, setAddProfessionalOpen] = useState(false);
  const [openEditProfessional, setEditProfessionalOpen] = useState(false);
  const [selectedProfessional, setSelectedProfessional] = useState(null);
  const [openAlert, setAlertOpen] = useState(false);
  const { data: team, loading, error, reload } = useTeamData(vendorId);
  const pathname = usePathname();

  if (loading) return <Loading />;
  if (!team) return <p>{error || "No vendor found."}</p>;

  const viewer = team.viewer;
  const manageAllowed = canManage || pathname.includes("edit-business") || viewer.kind === "staff";
  const canModify = manageAllowed && can(viewer, "manageProfessionals", "modify");
  const professionals = locationId ? team.professionals.filter((professional) => professional.locationId === locationId) : team.professionals;
  const showLocation = !locationId && team.locations.length > 1;

  const professionalLimit = Number(team.business.professionalLimit || 1);
  const canAddProfessional = team.business.professionalCount < professionalLimit;
  const defaultLocationId = locationId || team.locations[0]?.id;

  const handleDeleteProfessional = async () => {
    try {
      await teamRequest(`/api/professionals/${selectedProfessional.id}`, { method: "DELETE" });
      toast.success("Professional deleted successfully");
      await reload();
    } catch (err) {
      toast.error(err.message || "Failed to delete professional");
    }
  };

  const columns = 7 + (showLocation ? 1 : 0) + (canModify ? 1 : 0);

  return (
    <>
      <div className="card">
        <div className="card-header">
          {canModify && (
            <>
              {canAddProfessional ? (
                <Button onClick={() => setAddProfessionalOpen(true)}>Add Professional</Button>
              ) : (
                <Alert className="max-w-lg border-amber-200 bg-amber-50 text-amber-900">
                  <InfoIcon className="text-amber-900 !top-[12px]" />
                  <AlertTitle className="mb-0">
                    Professional limit reached. Your subscription allows only {professionalLimit} professional{professionalLimit !== 1 ? "s" : ""}.
                  </AlertTitle>
                </Alert>
              )}
              {openAddProfessional && (
                <AddProfessional
                  open={openAddProfessional}
                  setAddProfessionalOpen={setAddProfessionalOpen}
                  vendorId={vendorId || team.business.id}
                  roles={team.roles}
                  locationId={defaultLocationId}
                  onAdded={reload}
                />
              )}
            </>
          )}
        </div>
        <div className="card-body">
          <TableFrame className="mt-3">
            <Table className={dataTableClass}>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">#</TableHead>
                  <TableHead>Professional Name</TableHead>
                  <TableHead>Role</TableHead>
                  {showLocation && <TableHead>Location</TableHead>}
                  <TableHead>Access Level</TableHead>
                  <TableHead>Services</TableHead>
                  <TableHead>Login</TableHead>
                  <TableHead>Status</TableHead>
                  {canModify && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {professionals.length > 0 ? (
                  professionals.map((professional, index) => {
                    const isSelf = viewer.professionalId === professional.id;
                    return (
                      <TableRow key={professional.id}>
                        <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                        <TableCell>
                          <p className="font-medium text-foreground">{professional.name}{isSelf && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</p>
                          <p className="text-xs text-muted-foreground">{professional.email}</p>
                          {professional.phone && <p className="text-xs text-muted-foreground">{professional.phone}</p>}
                        </TableCell>
                        <TableCell>{professional.role?.name || "-"}</TableCell>
                        {showLocation && <TableCell>{professional.location?.name || professional.location?.address || "-"}</TableCell>}
                        <TableCell>
                          <Badge variant="outline">{professional.accessLevelRef?.name || getAccessLevel(professional.accessLevel)?.label || "Professionals"}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {professional.services.length ? (
                            <span title={professional.services.map((service) => service.name).join(", ")}>
                              {professional.services.length} service{professional.services.length === 1 ? "" : "s"}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">None</span>
                          )}
                        </TableCell>
                        <TableCell><LoginStateBadge state={professional.loginState} /></TableCell>
                        <TableCell>
                          <StatusBadge status={professional.status === "ACTIVE" ? "ACTIVE" : "INACTIVE"} />
                        </TableCell>
                        {canModify && (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground"
                                aria-label="Edit professional"
                                onClick={() => {
                                  setSelectedProfessional(professional);
                                  setEditProfessionalOpen(true);
                                }}
                              >
                                <PencilLineIcon size={18} />
                              </Button>
                              {!isSelf && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                                  aria-label="Delete professional"
                                  onClick={() => {
                                    setSelectedProfessional(professional);
                                    setAlertOpen(true);
                                  }}
                                >
                                  <TrashIcon size={18} />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                ) : (
                  <TableEmptyRow columns={columns} icon={UsersRound} title="No professionals found." />
                )}
              </TableBody>
            </Table>
          </TableFrame>
        </div>
      </div>
      {selectedProfessional && openEditProfessional && (
        <EditProfessional
          openEdit={openEditProfessional}
          setEditProfessionalOpen={setEditProfessionalOpen}
          vendorId={vendorId || team.business.id}
          professional={selectedProfessional}
          roles={team.roles}
          locationId={locationId}
          onEdited={reload}
        />
      )}
      {openAlert && (
        <ConfirmAlert
          open={openAlert}
          onOpenChange={setAlertOpen}
          title="Delete Professional?"
          description={selectedProfessional ? `Are you sure you want to delete professional "${selectedProfessional.name}"? Their login is removed too.` : "Are you sure you want to delete this professional?"}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={handleDeleteProfessional}
        />
      )}
    </>
  );
}
