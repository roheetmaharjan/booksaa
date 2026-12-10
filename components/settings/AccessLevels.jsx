"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Lock, PenIcon, Plus, RotateCcw, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCESS_LEVEL_DESCRIPTION_MAX,
  ACCESS_LEVEL_NAME_MAX,
  ASSIGNABLE_ACCESS_LEVELS,
  PERMISSION_GROUPS,
  PERMISSIONS,
  resolvePermissions,
} from "@/constants/access-levels";

const MODE_LABELS = { view: "View", modify: "Modify" };
const DEFAULT_BASE_LEVEL = "PROFESSIONAL";

function countEnabled(permissions) {
  return PERMISSIONS.filter((permission) => {
    const value = permissions?.[permission.key];
    return permission.type === "switch" ? value : value?.view || value?.modify;
  }).length;
}

function memberLabel(count) {
  return `${count} professional${count === 1 ? "" : "s"}`;
}

async function readJson(response, fallback) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}

/**
 * Settings → Access Levels. `slug` picks the business for platform admins; the owner's own
 * business is used otherwise. In the professional portal, `readOnly` is set for staff who may only
 * view levels, and `ownLevelId` marks the viewer's own level, which they can't change.
 */
export default function AccessLevels({ slug, readOnly = false, ownLevelId = null }) {
  const [levels, setLevels] = useState(null);
  const [loading, setLoading] = useState(true);
  // null = list, "new" = create form, otherwise the id of the level being edited.
  const [editingId, setEditingId] = useState(null);
  const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";

  const load = async () => {
    const data = await readJson(await fetch(`/api/businesses/access-levels${query}`, { cache: "no-store" }), "Unable to load access levels.");
    setLevels(data.accessLevels);
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/businesses/access-levels${query}`, { cache: "no-store" })
      .then((response) => readJson(response, "Unable to load access levels."))
      .then((data) => active && setLevels(data.accessLevels))
      .catch((error) => active && toast.error(error.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [query]);

  const handleSaved = (saved) => {
    setLevels((current) => {
      const exists = current.some((level) => level.id === saved.id);
      return exists ? current.map((level) => (level.id === saved.id ? saved : level)) : [...current, saved];
    });
    setEditingId(saved.id);
  };

  const handleDeleted = async () => {
    setEditingId(null);
    try {
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  if (loading) return <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading access levels" /></div>;
  if (!levels) return <Alert variant="destructive"><AlertTitle>Access levels could not be loaded.</AlertTitle><AlertDescription>Refresh this page and try again.</AlertDescription></Alert>;

  if (editingId) {
    const editing = editingId === "new" ? null : levels.find((level) => level.id === editingId);
    return (
      <EditAccessLevel
        key={editingId}
        level={editing}
        levels={levels}
        query={query}
        onBack={() => setEditingId(null)}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
        viewOnly={readOnly || editingId === ownLevelId}
        viewOnlyReason={editingId === ownLevelId ? "This is your own access level, so you can't change it." : "Your access level lets you view access levels but not change them."}
      />
    );
  }

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Access levels</CardTitle>
          <CardDescription>Control what each type of team member can see and do in your business.</CardDescription>
        </div>
        {!readOnly && (
          <Button type="button" size="sm" className="shrink-0" onClick={() => setEditingId("new")}>
            <Plus className="mr-1.5 size-4" />Create access level
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {levels.map((level) => (
          <div key={level.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-md bg-muted p-2">
                {level.locked ? <Lock className="size-4" /> : <ShieldCheck className="size-4" />}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{level.name}</p>
                  {level.id === ownLevelId && <Badge variant="outline">Your level</Badge>}
                  <Badge variant="secondary">{level.isSystem ? "Built-in" : "Custom"}</Badge>
                  {level.locked ? (
                    <Badge variant="outline">Full access</Badge>
                  ) : (
                    <Badge variant="outline">{countEnabled(level.permissions)} of {PERMISSIONS.length} permissions</Badge>
                  )}
                  {level.customized && <Badge variant="outline">Customized</Badge>}
                  {!level.locked && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <UsersRound className="size-3.5" />{memberLabel(level.memberCount)}
                    </span>
                  )}
                </div>
                {level.description && <p className="text-sm text-muted-foreground">{level.description}</p>}
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setEditingId(level.id)}>
              {level.locked || readOnly || level.id === ownLevelId ? "View" : <><PenIcon className="mr-2 size-3.5" />Edit</>}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function EditAccessLevel({ level, levels, query, onBack, onSaved, onDeleted, viewOnly = false, viewOnlyReason = "" }) {
  const isNew = !level;
  const readOnly = Boolean(level?.locked) || viewOnly;
  const canRename = (isNew || !level.isSystem) && !readOnly;

  const initial = useMemo(() => ({
    name: level?.name || "",
    description: level?.description || "",
    baseLevel: level?.baseLevel || DEFAULT_BASE_LEVEL,
    permissions: level?.permissions || resolvePermissions(DEFAULT_BASE_LEVEL, {}),
  }), [level]);

  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const dirty = useMemo(() => JSON.stringify(values) !== JSON.stringify(initial), [values, initial]);

  useEffect(() => {
    setValues(initial);
  }, [initial]);

  useEffect(() => {
    if (!dirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const setField = (field, value) => setValues((current) => ({ ...current, [field]: value }));
  const setPermissions = (update) => setValues((current) => ({ ...current, permissions: update(current.permissions) }));
  const setSwitch = (key, checked) => setPermissions((current) => ({ ...current, [key]: checked }));

  // Modify implies view: ticking Modify ticks View, unticking View unticks Modify.
  const setMode = (permission, mode, checked) => {
    setPermissions((current) => {
      const next = { ...current[permission.key], [mode]: checked };
      const hasView = permission.modes.includes("view");
      if (mode === "modify" && checked && hasView) next.view = true;
      if (mode === "view" && !checked) next.modify = false;
      return { ...current, [permission.key]: next };
    });
  };

  // A new level starts from the chosen tier's default permissions.
  const handleBaseLevelChange = (baseLevel) => {
    setValues((current) => ({ ...current, baseLevel, permissions: resolvePermissions(baseLevel, {}) }));
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = { permissions: values.permissions };
      if (canRename) Object.assign(body, { name: values.name, description: values.description });
      if (isNew) body.baseLevel = values.baseLevel;
      const response = await fetch(isNew ? `/api/businesses/access-levels${query}` : `/api/businesses/access-levels/${level.id}${query}`, {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await readJson(response, "Unable to save access level.");
      onSaved(data.accessLevel);
      toast.success(isNew ? `${data.accessLevel.name} access level created.` : `${data.accessLevel.name} access level saved.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm(`Restore the default permissions for ${level.name}?`)) return;
    setResetting(true);
    try {
      const data = await readJson(await fetch(`/api/businesses/access-levels/${level.id}/reset${query}`, { method: "POST" }), "Unable to reset access level.");
      onSaved(data.accessLevel);
      toast.success(`${level.name} reset to defaults.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setResetting(false);
    }
  };

  const handleBack = () => {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    onBack();
  };

  const title = isNew ? "Create access level" : readOnly ? level.name : `Edit access level: ${level.name}`;

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div className="space-y-1.5">
            <Button type="button" variant="ghost" size="sm" className="-ml-2 h-8 px-2" onClick={handleBack}>
              <ArrowLeft className="mr-1 size-4" />Access levels
            </Button>
            <CardTitle>{title}</CardTitle>
            {!canRename && level.description && <CardDescription>{level.description}</CardDescription>}
            {!isNew && !readOnly && <CardDescription>Used by {memberLabel(level.memberCount)}.</CardDescription>}
          </div>
          <div className="flex shrink-0 gap-2">
            {!readOnly && level?.isSystem && level.customized && (
              <Button type="button" variant="outline" size="sm" disabled={resetting || saving} onClick={handleReset}>
                {resetting ? <Loader2 className="mr-2 size-4 animate-spin" /> : <RotateCcw className="mr-2 size-4" />}Reset to defaults
              </Button>
            )}
            {!isNew && !level.isSystem && !readOnly && (
              <Button type="button" variant="outline" size="sm" className="text-red-600" disabled={saving} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="mr-2 size-4" />Delete
              </Button>
            )}
          </div>
        </CardHeader>
        {readOnly && (
          <CardContent className="pt-0">
            <Alert>
              <Lock className="size-4" />
              {level?.locked ? (
                <>
                  <AlertTitle>Full access</AlertTitle>
                  <AlertDescription>The Owner access level always has every permission and cannot be changed.</AlertDescription>
                </>
              ) : (
                <>
                  <AlertTitle>View only</AlertTitle>
                  <AlertDescription>{viewOnlyReason}</AlertDescription>
                </>
              )}
            </Alert>
          </CardContent>
        )}
        {canRename && (
          <CardContent className="grid gap-4 pt-0 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="access-level-name">Name <span className="astrick">*</span></Label>
              <Input
                id="access-level-name"
                value={values.name}
                maxLength={ACCESS_LEVEL_NAME_MAX}
                required
                placeholder="e.g. Front desk"
                onChange={(event) => setField("name", event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="access-level-base">Based on</Label>
              {isNew ? (
                <Select value={values.baseLevel} onValueChange={handleBaseLevelChange}>
                  <SelectTrigger id="access-level-base"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ASSIGNABLE_ACCESS_LEVELS.map((tier) => (
                      <SelectItem key={tier.key} value={tier.key}>{tier.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input id="access-level-base" value={ASSIGNABLE_ACCESS_LEVELS.find((tier) => tier.key === level.baseLevel)?.label || level.baseLevel} disabled />
              )}
              <p className="text-xs text-muted-foreground">
                {isNew ? "Permissions start from this level's defaults. You can change them below." : "Where this level's default permissions came from."}
              </p>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="access-level-description">Description</Label>
              <Textarea
                id="access-level-description"
                value={values.description}
                maxLength={ACCESS_LEVEL_DESCRIPTION_MAX}
                rows={2}
                placeholder="Who this access level is for"
                onChange={(event) => setField("description", event.target.value)}
              />
            </div>
          </CardContent>
        )}
      </Card>

      {PERMISSION_GROUPS.map((group) => (
        <Card key={group.key}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{group.label}</CardTitle>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {group.permissions.map((permission) => (
              <div key={permission.key} className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-medium">{permission.label}</p>
                  <p className="text-sm text-muted-foreground">{permission.description}</p>
                </div>
                {permission.type === "switch" ? (
                  <Switch
                    aria-label={permission.label}
                    checked={Boolean(values.permissions[permission.key])}
                    disabled={readOnly}
                    onCheckedChange={(checked) => setSwitch(permission.key, checked)}
                  />
                ) : (
                  <div className="flex shrink-0 items-center gap-5">
                    {permission.modes.map((mode) => {
                      const id = `${level?.id || "new"}-${permission.key}-${mode}`;
                      return (
                        <div key={mode} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={Boolean(values.permissions[permission.key]?.[mode])}
                            disabled={readOnly}
                            onCheckedChange={(checked) => setMode(permission, mode, checked === true)}
                          />
                          <Label htmlFor={id} className="text-sm font-normal">{MODE_LABELS[mode]}</Label>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      {!readOnly && (
        <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-white py-3">
          <Button type="button" variant="outline" disabled={!dirty || saving} onClick={() => setValues(initial)}>Discard</Button>
          <Button type="submit" disabled={(!dirty && !isNew) || saving || (canRename && !values.name.trim())}>
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
            {saving ? "Saving..." : isNew ? "Create access level" : "Save changes"}
          </Button>
        </div>
      )}

      {deleteOpen && (
        <DeleteAccessLevelDialog
          level={level}
          levels={levels}
          query={query}
          onClose={() => setDeleteOpen(false)}
          onDeleted={onDeleted}
        />
      )}
    </form>
  );
}

function DeleteAccessLevelDialog({ level, levels, query, onClose, onDeleted }) {
  const targets = levels.filter((candidate) => candidate.id !== level.id && candidate.assignable);
  const needsTarget = level.memberCount > 0;
  const [reassignToId, setReassignToId] = useState("");
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const response = await fetch(`/api/businesses/access-levels/${level.id}${query}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(needsTarget ? { reassignToId } : {}),
      });
      const data = await readJson(response, "Unable to delete access level.");
      const target = targets.find((candidate) => candidate.id === data.movedTo);
      toast.success(target ? `${level.name} deleted. ${memberLabel(data.moved)} moved to ${target.name}.` : `${level.name} deleted.`);
      onClose();
      onDeleted();
    } catch (error) {
      toast.error(error.message);
      setDeleting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !deleting && onClose()}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Delete {level.name}?</DialogTitle>
          <DialogDescription>
            {needsTarget
              ? `${memberLabel(level.memberCount)} use this access level. Choose the access level they should move to.`
              : "No professionals use this access level. This can't be undone."}
          </DialogDescription>
        </DialogHeader>
        {needsTarget && (
          <div className="space-y-2">
            <Label htmlFor="reassign-access-level">Move professionals to</Label>
            <Select value={reassignToId} onValueChange={setReassignToId}>
              <SelectTrigger id="reassign-access-level"><SelectValue placeholder="Select an access level" /></SelectTrigger>
              <SelectContent>
                {targets.map((target) => (
                  <SelectItem key={target.id} value={target.id}>{target.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={deleting} onClick={onClose}>Cancel</Button>
          <Button type="button" variant="destructive" disabled={deleting || (needsTarget && !reassignToId)} onClick={handleDelete}>
            {deleting && <Loader2 className="mr-2 size-4 animate-spin" />}Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
