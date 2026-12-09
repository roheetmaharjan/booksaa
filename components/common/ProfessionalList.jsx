import { useState, useEffect, lazy } from "react";
import { TrashIcon, PencilLineIcon, InfoIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { usePathname, useRouter } from "next/navigation";
import Loading from "@/components/common/Loading";
import AddProfessional from "@/components/modals/AddProfessional";
import ConfirmAlert from "@/components/common/ConfirmAlert";
import EditProfessional from "@/components/modals/EditProfessional";
import { useFetch } from "@/hooks/useFetch";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UsersRound } from "lucide-react";
import { getAccessLevel } from "@/constants/access-levels";
import { dataTableClass, TableFrame, TableEmptyRow, StatusBadge } from "@/components/common/DataTable";

export default function ProfessionalList({ vendorId, locationId, canManage = false }) {
  const [openAddProfessional, setAddProfessionalOpen] = useState(false);
  const [openEditProfessional, setEditProfessionalOpen] = useState(false);
  const [selectedProfessional, setSelectedProfessional] = useState(null);
  const [vendor, setVendorDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openAlert, setAlertOpen] = useState(false);
  const {
    data: fetchedRoles,
    rolesLoading,
    error,
  } = useFetch(`${process.env.NEXT_PUBLIC_API_URL}/api/professional-roles`, {
    lazy: true,
  });

  const [roles, setRoles] = useState([]);
  useEffect(() => {
    if (fetchedRoles) {
      setRoles(fetchedRoles);
    }
  }, [fetchedRoles]);

  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!vendorId) return;
    setLoading(true);
    const url = locationId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}?locationId=${locationId}` : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`;
    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        setVendorDetail(data);
        setLoading(false);
      })
      .catch((err) => {
        setVendorDetail(null);
        setLoading(false);
        toast.error(err.message);
      });
  }, [vendorId, locationId]);

  if (loading) return <Loading />;
  if (!vendor) return <p>No vendor found.</p>;

  const professionalLimit = Number(vendor.subscriptionProfessionalLimit || vendor.billingSummary?.professionalCount || vendor.plan?.professional || 1);
  const currentProfessionalCount = Number(vendor.billingSummary?.actualProfessionalCount || vendor.professionals?.length || 0);
  const canAddProfessional = currentProfessionalCount < professionalLimit;

  // show button only if pathname contains "edit-business" or canManage is true
  const showAddButton = canManage || pathname.includes("edit-business");
  const showActionButton = canManage || pathname.includes("edit-business");

  const handleDeleteProfessionalClick = (professional) => {
    setSelectedProfessional(professional);
    setAlertOpen(true);
  };

  const handleEditProfessionalClick = (professional) => {
    setSelectedProfessional(professional);
    setEditProfessionalOpen(true);
  };

  const withSelectedLocation = (href) => {
    if (!selectedLocationId) return href;
    const params = new URLSearchParams(searchParams.toString());
    params.set("locationId", selectedLocationId);
    return `${href}?${params.toString()}`;
  };

  const navigateTo = (href) => {
    setProfileOpen(false);

    if (startTransition) {
      startTransition(() => router.push(href));
      return;
    }

    router.push(href);
  };

  const handleDeleteProfessional = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/professionals/${selectedProfessional.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Professional deleted successfully");
        const updated = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`).then((res) => res.json());
        setVendorDetail(updated);
      } else {
        toast.error(data.error || "Failed to delete professional");
      }
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("An error occured");
    }
  };

  return (
    <>
      <div className="card">
        <div className="card-header">
          {showAddButton && (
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
                  vendorId={vendorId}
                  roles={roles}
                  vendor={vendor}
                  locationId={locationId || vendor.selectedLocationId}
                  onAdded={async () => {
                    const updatedVendor = await fetch(locationId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}?locationId=${locationId}` : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`).then((r) => r.json());
                    setVendorDetail(updatedVendor);
                  }}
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
                <TableHead>Access Level</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Status</TableHead>
                {showActionButton && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {vendor.professionals?.length > 0 ? (
                vendor.professionals.map((professional, index) => (
                  <TableRow key={professional.id}>
                    <TableCell className="text-muted-foreground">{index + 1}</TableCell>
                    <TableCell>
                      <p className="font-medium text-foreground">{professional.name}</p>
                      <p className="text-xs text-muted-foreground">{professional.email}</p>
                    </TableCell>
                    <TableCell>{professional.role?.name || "-"}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{getAccessLevel(professional.accessLevel)?.label || "Professionals"}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{professional.phone || "-"}</TableCell>
                    <TableCell>
                      <StatusBadge status={professional.status === "ACTIVE" ? "ACTIVE" : "INACTIVE"} />
                    </TableCell>
                    {showActionButton && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Edit professional" onClick={() => handleEditProfessionalClick(professional)}>
                            <PencilLineIcon size={18} />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700" aria-label="Delete professional" onClick={() => handleDeleteProfessionalClick(professional)}>
                            <TrashIcon size={18} />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              ) : (
                <TableEmptyRow columns={showActionButton ? 7 : 6} icon={UsersRound} title="No professionals found." />
              )}
            </TableBody>
          </Table>
          </TableFrame>
        </div>
      </div>
      {selectedProfessional && (
        <EditProfessional
          openEdit={openEditProfessional}
          setEditProfessionalOpen={setEditProfessionalOpen}
          vendorId={vendorId}
          professional={selectedProfessional}
          roles={roles}
          locationId={locationId || vendor.selectedLocationId}
          onEdited={async () => {
            const updatedVendor = await fetch(locationId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}?locationId=${locationId}` : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`).then((r) => r.json());
            setVendorDetail(updatedVendor);
          }}
        />
      )}
      {openAlert && <ConfirmAlert open={openAlert} onOpenChange={setAlertOpen} title="Delete Professional?" description={selectedProfessional ? `Are you sure you want to delete professional "${selectedProfessional.name}"?` : "Are you sure you want to delete this professional?"} confirmLabel="Delete" cancelLabel="Cancel" onConfirm={handleDeleteProfessional} />}
    </>
  );
}
