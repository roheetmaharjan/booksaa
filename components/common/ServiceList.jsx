import { useState, useEffect } from "react";
import AddService from "@/components/modals/AddService";
import EditService from "@/components/modals/EditService";
import ConfirmAlert from "@/components/common/ConfirmAlert";
import Loading from "@/components/common/Loading";
import { TrashIcon, PencilLineIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { usePathname, useRouter } from "next/navigation";
import { useFetch } from "@/hooks/useFetch";
import { Card, CardContent, CardHeader } from "../ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Scissors } from "lucide-react";
import { dataTableClass, TableFrame, TableEmptyRow } from "@/components/common/DataTable";
import { formatVendorCurrency } from "@/lib/vendor-currency";

export default function ServiceList({ vendorId, locationId, canManage = false }) {
  const [openAddService, setAddServiceOpen] = useState(false);
  const [openEditService, setEditServiceOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(null);
  const [vendor, setVendorDetail] = useState(null);
  const [openAlert, setAlertOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const { data: fetchedLocations } = useFetch(vendorId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}/locations` : null);
  const [locations, setLocations] = useState([]);

  useEffect(() => {
    if (fetchedLocations) {
      setLocations(fetchedLocations);
    }
  }, [fetchedLocations]);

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

  const pathname = usePathname();

  if (loading) return <Loading />;
  if (!vendor) return <p>No vendor found.</p>;

  // show button only if pathname contains "edit-business" or canManage is true
  const showAddButton = canManage || pathname.includes("edit-business");
  const showActionButton = canManage || pathname.includes("edit-business");

  const handleDeleteServiceClick = (service) => {
    setSelectedService(service);
    setAlertOpen(true);
  };

  const handleEditServiceClick = (service) => {
    setSelectedService(service);
    setEditServiceOpen(true);
  };

  const handleDeleteService = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/services/${selectedService.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Service deleted successfully");
        const updated = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`).then((res) => res.json());
        setVendorDetail(updated);
      } else {
        toast.error(data.error || "Failed to delete service");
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
              <Button onClick={() => setAddServiceOpen(true)}>Add Service</Button>
              <AddService
                open={openAddService}
                setAddServiceOpen={setAddServiceOpen}
                vendorId={vendorId}
                locations={locations}
                locationId={locationId || vendor.selectedLocationId}
                slug={vendor.slug}
                onAdded={async () => {
                  const updatedVendor = await fetch(locationId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}?locationId=${locationId}` : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`).then((r) => r.json());
                  setVendorDetail(updatedVendor);
                }}
              />
            </>
          )}
        </div>
        <div className="card-body">
          <TableFrame>
          <Table className={dataTableClass}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">#</TableHead>
                <TableHead className="w-16">Color</TableHead>
                <TableHead>Service Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Price</TableHead>
                <TableHead>Duration</TableHead>
                {showActionButton && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>

            <TableBody>
              {vendor.services && vendor.services.length > 0 ? (
                vendor.services.map((service, index) => (
                  <TableRow key={service.id}>
                    <TableCell className="text-muted-foreground">{index + 1}</TableCell>

                    <TableCell>
                      <span
                        className="inline-block h-5 w-5 rounded-full border border-gray-200"
                        style={{
                          backgroundColor: service.color || "#2563eb",
                        }}
                      />
                    </TableCell>

                    <TableCell className="font-medium text-foreground">{service.name}</TableCell>

                    <TableCell className="max-w-sm text-muted-foreground">{service.description || "-"}</TableCell>

                    <TableCell className="whitespace-nowrap">{formatVendorCurrency(service.price, vendor.currencyCode)}</TableCell>

                    <TableCell className="whitespace-nowrap">{service.duration} min</TableCell>

                    {showActionButton && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Edit service" onClick={() => handleEditServiceClick(service)}>
                            <PencilLineIcon size={18} />
                          </Button>

                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700" aria-label="Delete service" onClick={() => handleDeleteServiceClick(service)}>
                            <TrashIcon size={18} />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              ) : (
                <TableEmptyRow columns={showActionButton ? 7 : 6} icon={Scissors} title="No services found." />
              )}
            </TableBody>
          </Table>
          </TableFrame>
          {selectedService && (
            <EditService
              openEdit={openEditService}
              setEditServiceOpen={setEditServiceOpen}
              vendorId={vendorId}
              locations={locations}
              locationId={locationId || vendor.selectedLocationId}
              slug={vendor.slug}
              service={selectedService}
              onEdited={async () => {
                const updatedVendor = await fetch(locationId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}?locationId=${locationId}` : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`).then((r) => r.json());
                setVendorDetail(updatedVendor);
              }}
            />
          )}
          {openAlert && <ConfirmAlert open={openAlert} onOpenChange={setAlertOpen} title="Delete Service?" description={selectedService ? `Are you sure you want to delete service "${selectedService.name}"?` : "Are you sure you want to delete this service?"} confirmLabel="Delete" cancelLabel="Cancel" onConfirm={handleDeleteService} />}
        </div>
      </div>
    </>
  );
}
