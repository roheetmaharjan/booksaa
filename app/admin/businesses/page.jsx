"use client";

import { UsersLayout } from "@/app/admin/layout";
import { Button } from "@/components/ui/button";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { TrashIcon, PencilLineIcon } from "@phosphor-icons/react";
import ConfirmAlert from "@/components/common/ConfirmAlert";
import { Badge } from "@/components/ui/badge";
import Loading from "@/components/common/Loading";
import { useRouter } from "next/navigation";
import AddBusinessWizard from "@/components/modals/AddBusinessWizard";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Store } from "lucide-react";
import {
  PageHeader,
  TableCard,
  SearchInput,
  StatusBadge,
  Initials,
  TableEmptyRow,
  TableLoadingRows,
  tableHeadRowClass,
  tableHeadClass,
  tableCellClass,
} from "@/components/components_admin/AdminUI";

export default function VendorsList() {
  const [vendors, setVendors] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [selectedVendorId, setSelectedVendorId] = useState(null);
  const [editLoading, setEditLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const router = useRouter();

  useEffect(() => {
    const fetchVendors = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses`);
        if (!res.ok) throw new Error("Failed to fetch vendors");
        const data = await res.json();
        setVendors(data.vendors || data);
      } catch (error) {
        console.error("Failed to fetch vendors:", error);
        setVendors([]);
      } finally {
        setLoading(false);
      }
    };

    if (!addOpen) {
      fetchVendors();
    }
  }, [addOpen]);

  const handleDeleteClick = (vendorId) => {
    setSelectedVendorId(vendorId);
    setOpen(true);
  };

  const handleDelete = async (vendorId) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Business deleted successfully");
        const updated = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses`).then((res) =>
          res.json()
        );
        setVendors(updated);
      } else {
        toast.error(data.error || "failed to delete vendor");
      }
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("An error occured");
    } finally {
      setOpen(false);
      setSelectedVendorId(null);
    }
  };
  const handleEditClick = (vendorId) => {
    setEditLoading(true);
    router.push(`/admin/businesses/${vendorId}/edit-business`);
  };

  const vendorList = Array.isArray(vendors) ? vendors : vendors?.vendors || [];
  const query = search.trim().toLowerCase();
  const filteredVendors = query
    ? vendorList.filter((vendor) =>
        [
          vendor.name,
          vendor.user?.firstname,
          vendor.user?.lastname,
          vendor.user?.email,
          vendor.plan?.name,
        ].some((value) => String(value || "").toLowerCase().includes(query))
      )
    : vendorList;

  return (
    <UsersLayout>
      {editLoading ? (
        <Loading />
      ) : (
        <>
          <PageHeader
            title="Businesses"
            description="Manage businesses, their plans and account status."
            actions={
              <Button onClick={() => setAddOpen(true)}>
                <Plus />
                Add Business
              </Button>
            }
          />
          {addOpen && <AddBusinessWizard open={addOpen} setAddOpen={setAddOpen} />}

          <TableCard
            toolbar={
              <>
                <SearchInput value={search} onChange={setSearch} placeholder="Search business, owner or plan..." />
                <p className="text-sm text-muted-foreground">
                  {filteredVendors.length} {filteredVendors.length === 1 ? "business" : "businesses"}
                </p>
              </>
            }
          >
            <Table>
              <TableHeader>
                <TableRow className={tableHeadRowClass}>
                  <TableHead className={`${tableHeadClass} w-14`}>#</TableHead>
                  <TableHead className={tableHeadClass}>Business</TableHead>
                  <TableHead className={tableHeadClass}>Owner</TableHead>
                  <TableHead className={tableHeadClass}>Plan</TableHead>
                  <TableHead className={tableHeadClass}>Profile</TableHead>
                  <TableHead className={tableHeadClass}>Status</TableHead>
                  <TableHead className={`${tableHeadClass} text-right`}>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableLoadingRows columns={7} />
                ) : filteredVendors.length === 0 ? (
                  <TableEmptyRow
                    columns={7}
                    icon={Store}
                    title={query ? "No matching businesses" : "No Businesses found."}
                    description={query ? "Try a different search term." : "Add a business to get started."}
                  />
                ) : (
                  filteredVendors.map((vendor, idx) => (
                    <TableRow key={vendor.id || idx}>
                      <TableCell className={`${tableCellClass} text-muted-foreground`}>{idx + 1}</TableCell>
                      <TableCell className={tableCellClass}>
                        <div className="flex items-center gap-3">
                          {vendor.image ? (
                            <img
                              src={vendor.image}
                              alt={`${vendor.name} Image`}
                              className="h-10 w-10 shrink-0 rounded-lg border object-cover"
                            />
                          ) : (
                            <Initials name={vendor.name} className="h-10 w-10 text-sm" />
                          )}
                          <button
                            onClick={() => handleEditClick(vendor.id)}
                            className="truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {vendor.name || "N/A"}
                          </button>
                        </div>
                      </TableCell>
                      <TableCell className={tableCellClass}>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {`${vendor.user?.firstname || ""} ${vendor.user?.lastname || ""}`.trim() || "-"}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{vendor.user?.email || "-"}</p>
                        </div>
                      </TableCell>
                      <TableCell className={tableCellClass}>
                        {vendor.plan?.name ? (
                          <Badge variant="secondary" className="font-medium shadow-none">
                            {vendor.plan.name}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className={tableCellClass}>
                        <span
                          className={
                            vendor.isComplete
                              ? "text-sm font-medium text-emerald-700"
                              : "text-sm text-muted-foreground"
                          }
                        >
                          {vendor.isComplete ? "Completed" : "Incomplete"}
                        </span>
                      </TableCell>
                      <TableCell className={tableCellClass}>
                        <StatusBadge status={vendor.accountStatus} fallback={null} />
                      </TableCell>
                      <TableCell className={`${tableCellClass} text-right`}>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground"
                            aria-label="Edit business"
                            onClick={() => handleEditClick(vendor.id)}
                          >
                            <PencilLineIcon size={18} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                            aria-label="Delete business"
                            onClick={() => handleDeleteClick(vendor.id)}
                          >
                            <TrashIcon size={18} />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableCard>
          {open && (
            <ConfirmAlert
              open={open}
              onOpenChange={setOpen}
              title="Delete Vendor?"
              description={`Are you sure you want to delete vendor ID: ${selectedVendorId}?`}
              confirmLabel="Delete"
              cancelLabel="Cancel"
              onConfirm={() => handleDelete(selectedVendorId)}
            />
          )}
        </>
      )}
    </UsersLayout>
  );
}
