"use client";
import { UsersLayout } from "./../layout";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PencilLineIcon, TrashIcon } from "@phosphor-icons/react";
import ConfirmAlert from "@/components/common/ConfirmAlert";
import { toast } from "sonner";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserPlus, UsersRound } from "lucide-react";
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

export default function Users() {
  const [users, setUsers] = useState([]);
  const [open, setOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    firstname: "",
    lastname: "",
    email: "",
    role: "",
  });
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/users`)
      .then((res) => res.json())
      .then((data) => setUsers(data))
      .catch((error) => console.error("Failed to fetch users:", error))
      .finally(() => setLoading(false));
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleRoleChange = (value) => {
    setForm({ ...form, role: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/users/invite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
  };

  const handleDeleteClick = (userId) => {
    setSelectedUserId(userId);
    setOpen(true);
  };

  const handleDelete = async (userId) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/users/${userId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Users deleted successfully");
        const updated = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/users`).then((res) => res.json());
        setUsers(updated);
      } else {
        toast.error(data.error || "failed to delete user");
      }
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("An error occured");
    } finally {
      setOpen(false);
      setSelectedUserId(null);
    }
  };

  const userList = Array.isArray(users) ? users : [];
  const query = search.trim().toLowerCase();
  const filteredUsers = query
    ? userList.filter((user) =>
        [user.name, user.email, user.role].some((value) =>
          String(value || "").toLowerCase().includes(query)
        )
      )
    : userList;

  return (
    <UsersLayout>
      <PageHeader
        title="Users"
        description="Everyone with access to the platform: admins, vendors and customers."
        actions={
          <Dialog>
            <DialogTrigger asChild>
              <Button>
                <UserPlus />
                Invite User
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[525px]">
              <DialogHeader className="mb-2">
                <DialogTitle>Invite User</DialogTitle>
                <DialogDescription>Send an invitation email with a role assigned.</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmit}>
                <div className="grid gap-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label htmlFor="firstname">First name</Label>
                      <Input id="firstname" name="firstname" value={form.firstname} onChange={handleChange} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="lastname">Last name</Label>
                      <Input id="lastname" name="lastname" value={form.lastname} onChange={handleChange} />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      placeholder="example@gmail.com"
                      id="email"
                      name="email"
                      value={form.email}
                      onChange={handleChange}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="role">Role</Label>
                    <Select value={form.role} onValueChange={handleRoleChange}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="ADMIN">Admin</SelectItem>
                          <SelectItem value="VENDOR">Vendor</SelectItem>
                          <SelectItem value="CUSTOMER">Customer</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter className="mt-6 gap-2">
                  <DialogClose asChild>
                    <Button variant="outline" type="button">
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button type="submit">Send Invite</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      <TableCard
        toolbar={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name, email or role..." />
            <p className="text-sm text-muted-foreground">
              {filteredUsers.length} {filteredUsers.length === 1 ? "user" : "users"}
            </p>
          </>
        }
      >
        <Table>
          <TableHeader>
            <TableRow className={tableHeadRowClass}>
              <TableHead className={`${tableHeadClass} w-16`}>#</TableHead>
              <TableHead className={tableHeadClass}>Name</TableHead>
              <TableHead className={tableHeadClass}>Joined Date</TableHead>
              <TableHead className={tableHeadClass}>Role</TableHead>
              <TableHead className={tableHeadClass}>Status</TableHead>
              <TableHead className={`${tableHeadClass} text-right`}>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableLoadingRows columns={6} />
            ) : filteredUsers.length === 0 ? (
              <TableEmptyRow
                columns={6}
                icon={UsersRound}
                title={query ? "No matching users" : "You don't have any users"}
                description={query ? "Try a different search term." : "Invite a user to get started."}
              />
            ) : (
              filteredUsers.map((user, idx) => (
                <TableRow key={user.id}>
                  <TableCell className={`${tableCellClass} text-muted-foreground`}>{idx + 1}</TableCell>
                  <TableCell className={tableCellClass}>
                    <div className="flex items-center gap-3">
                      <Initials name={user.name} className="h-9 w-9 rounded-full text-sm" />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{user.name}</div>
                        <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className={`${tableCellClass} whitespace-nowrap text-muted-foreground`}>
                    {user.joinedAt}
                  </TableCell>
                  <TableCell className={tableCellClass}>
                    <Badge variant="secondary" className="font-medium capitalize shadow-none">
                      {String(user.role || "").toLowerCase()}
                    </Badge>
                  </TableCell>
                  <TableCell className={tableCellClass}>
                    <StatusBadge status={user.status} />
                  </TableCell>
                  <TableCell className={`${tableCellClass} text-right`}>
                    {user.role === "ADMIN" ? (
                      <span className="pr-3 text-muted-foreground">—</span>
                    ) : (
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground"
                          aria-label="Edit user"
                        >
                          <PencilLineIcon size={18} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                          aria-label="Delete user"
                          onClick={() => handleDeleteClick(user.id)}
                        >
                          <TrashIcon size={18} />
                        </Button>
                      </div>
                    )}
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
          title="Delete User?"
          description={`Are you sure you want to delete vendor ID: ${selectedUserId}?`}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={() => handleDelete(selectedUserId)}
        />
      )}
    </UsersLayout>
  );
}
