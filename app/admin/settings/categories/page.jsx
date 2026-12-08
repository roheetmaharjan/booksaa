"use client";
import { SettingsLayout } from "@/app/admin/layout";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Layers, Plus } from "lucide-react";
import {
  PageHeader,
  TableCard,
  SearchInput,
  TableEmptyRow,
  TableLoadingRows,
  tableHeadRowClass,
  tableHeadClass,
  tableCellClass,
} from "@/components/components_admin/AdminUI";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ConfirmAlert from "@/components/common/ConfirmAlert";
import { TrashIcon, PencilLineIcon } from "@phosphor-icons/react";
import { ASSET_TYPES } from "@/constants/storage";

export default function Users() {
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    id: "",
    name: "",
    image: "",
  });
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [openAlert, setAlertOpen] = useState(false);
  const [newImage, setNewImage] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [search, setSearch] = useState("");

  const refreshCategories = async () => {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/categories`, { cache: "no-store" });
    const categoryData = await response.json();
    if (!response.ok) {
      throw new Error(categoryData.error || "Failed to load categories.");
    }

    const storageKeys = categoryData
      .filter((category) => category.image?.startsWith("categories/"))
      .map((category) => category.image);
    let imageUrls = new Map();
    if (storageKeys.length > 0) {
      const imagesResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/view`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ keys: storageKeys }),
      });
      const imagesData = await imagesResponse.json();
      if (!imagesResponse.ok) {
        throw new Error(imagesData.error || "Failed to load category images.");
      }
      imageUrls = new Map((imagesData.images || []).map((image) => [image.key, image.url]));
    }

    setCategories(categoryData.map((category) => ({
      ...category,
      imageUrl: category.image?.startsWith("categories/")
        ? imageUrls.get(category.image) || ""
        : category.image?.startsWith("http") || category.image?.startsWith("/")
          ? category.image
          : category.image
            ? `/uploads/${category.image}`
            : "",
    })));
  };

  const uploadCategoryImage = async (file) => {
    if (file.size > 2 * 1024 * 1024) {
      throw new Error("Image too large. Maximum size is 2MB.");
    }

    const uploadResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        contentType: file.type,
        type: ASSET_TYPES.CATEGORY,
      }),
    });
    const uploadData = await uploadResponse.json();
    if (!uploadResponse.ok) {
      throw new Error(uploadData.error || "Failed to prepare category image upload.");
    }

    const storageResponse = await fetch(uploadData.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!storageResponse.ok) {
      throw new Error("Failed to upload category image.");
    }

    return uploadData.key;
  };

  useEffect(() => {
    refreshCategories()
      .catch((loadError) => {
        console.error("Error fetching categories:", loadError);
        toast.error(loadError.message || "Failed to load categories.");
      })
      .finally(() => setIsLoading(false));
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    try {
      if (!newImage) {
        setError("Please select an image.");
        return;
      }

      if (!form.name.trim()) {
        setError("Category name is required.");
        return;
      }

      setIsSaving(true);
      const imageKey = await uploadCategoryImage(newImage);

      const categoryRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/categories/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, image: imageKey }),
      });

      const categoryData = await categoryRes.json();
      if (!categoryRes.ok) {
        throw new Error(categoryData.error || "Category creation failed.");
      }

      setForm({ id: "", name: "", image: "" });
      setNewImage(null);
      setError("");
      setOpen(false);
      toast.success("Category has been created.");
      await refreshCategories();
    } catch (err) {
      console.error("Submit error:", err);
      setError(err.message || "Something went wrong.");
    } finally {
      setIsSaving(false);
    }
  };
  const handleDeleteClick = (categoryId) => {
    setSelectedCategoryId(categoryId);
    setAlertOpen(true);
  };
  const handleDelete = async (selectedCategoryId) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/categories/${selectedCategoryId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Category deleted successfully");
        await refreshCategories();
      } else {
        toast.error(data.error || "failed to delete user");
      }
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("An error occured");
    }
  };
  const handleEditClick = (category) => {
    setSelectedCategory(category);
    setNewName(category?.name || "");
    setNewImage(null);
    setEditOpen(true);
  };
  const handleUpdate = async () => {
    if (!newName.trim()) {
      toast.error("Name cannot be empty");
      return;
    }
    const categoryId = selectedCategory?.id;
    try {
      if (newImage && newImage.size > 2 * 1024 * 1024) {
        toast.error("Image too large. Maximum size is 2MB.");
        return;
      }
      setIsSaving(true);
      const image = newImage ? await uploadCategoryImage(newImage) : undefined;
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/categories/${categoryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), ...(image && { image }) }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Category updated successfully");
        setEditOpen(false);
        setNewImage(null);
        await refreshCategories();
      } else {
        toast.error(data.error || "failed to update user");
      }
    } catch (err) {
      console.error("Update error:", err);
      toast.error(err.message || "Failed to update category.");
    } finally {
      setIsSaving(false);
    }
  };

  const query = search.trim().toLowerCase();
  const filteredCategories = query
    ? categories.filter((category) => String(category.name || "").toLowerCase().includes(query))
    : categories;

  return (
    <SettingsLayout>
      <PageHeader
        title="Categories"
        description="Business categories shown to customers when browsing."
        actions={
          <Button
            onClick={() => {
              setNewImage(null);
              setError("");
              setOpen(true);
            }}
          >
            <Plus />
            Add Category
          </Button>
        }
      />

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setNewImage(null);
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Add Category</DialogTitle>
            <DialogDescription>Upload an image (max 2MB) and give the category a name.</DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="new-category-image">Image</Label>
                <Input
                  type="file"
                  name="image"
                  id="new-category-image"
                  accept="image/jpeg,image/png,image/webp"
                  className="cursor-pointer"
                  onChange={(e) => setNewImage(e.target.files?.[0] || null)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" value={form.name} onChange={handleChange} />
              </div>
            </div>
            <DialogFooter className="mt-6 gap-2">
              <DialogClose asChild>
                <Button variant="outline" type="button">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Uploading..." : "Add"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editOpen}
        onOpenChange={(nextOpen) => {
          setEditOpen(nextOpen);
          if (!nextOpen) setNewImage(null);
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Edit Category</DialogTitle>
            <DialogDescription>Leave the image empty to keep the current one.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="edit-category-image">Image</Label>
              <Input
                type="file"
                name="image"
                id="edit-category-image"
                accept="image/jpeg,image/png,image/webp"
                className="cursor-pointer"
                onChange={(e) => setNewImage(e.target.files?.[0] || null)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="edit-category-name">Name</Label>
              <Input
                id="edit-category-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Category name"
              />
            </div>
          </div>
          <DialogFooter className="mt-4 gap-2">
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={isSaving}>
              {isSaving ? "Uploading..." : "Update"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TableCard
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder="Search categories..." />
            <p className="text-sm text-muted-foreground">
              {filteredCategories.length} {filteredCategories.length === 1 ? "category" : "categories"}
            </p>
          </>
        }
      >
        <Table>
          <TableHeader>
            <TableRow className={tableHeadRowClass}>
              <TableHead className={`${tableHeadClass} w-14`}>#</TableHead>
              <TableHead className={`${tableHeadClass} w-24`}>Image</TableHead>
              <TableHead className={tableHeadClass}>Name</TableHead>
              <TableHead className={tableHeadClass}>Vendors</TableHead>
              <TableHead className={`${tableHeadClass} text-right`}>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableLoadingRows columns={5} />
            ) : filteredCategories.length === 0 ? (
              <TableEmptyRow
                columns={5}
                icon={Layers}
                title={query ? "No matching categories" : "No categories yet"}
                description={query ? "Try a different search term." : "Add a category to get started."}
              />
            ) : (
              filteredCategories.map((category, idx) => (
                <TableRow key={category.id}>
                  <TableCell className={`${tableCellClass} text-muted-foreground`}>{idx + 1}</TableCell>
                  <TableCell className={tableCellClass}>
                    <figure className="flex h-12 w-12 overflow-hidden rounded-lg border bg-muted">
                      {category.imageUrl ? (
                        <img
                          src={category.imageUrl}
                          alt={category.name || "Category"}
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </figure>
                  </TableCell>
                  <TableCell className={`${tableCellClass} font-medium text-foreground`}>{category.name}</TableCell>
                  <TableCell className={tableCellClass}>
                    <Badge variant="secondary" className="font-medium shadow-none">
                      {category._count?.vendors || 0}
                    </Badge>
                  </TableCell>
                  <TableCell className={`${tableCellClass} text-right`}>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        aria-label="Edit category"
                        onClick={() => handleEditClick(category)}
                      >
                        <PencilLineIcon size={18} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                        aria-label="Delete category"
                        onClick={() => handleDeleteClick(category.id)}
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

      <ConfirmAlert
        open={openAlert}
        onOpenChange={setAlertOpen}
        title="Delete Category?"
        description={`Are you sure you want to delete category ${selectedCategoryId}`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={() => {
          handleDelete(selectedCategoryId);
        }}
      />
    </SettingsLayout>
  );
}
