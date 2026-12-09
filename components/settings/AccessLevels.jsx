"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Lock, PenIcon, RotateCcw, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PERMISSION_GROUPS, PERMISSIONS } from "@/constants/access-levels";

const MODE_LABELS = { view: "View", modify: "Modify" };

function countEnabled(permissions) {
  return PERMISSIONS.filter((permission) => {
    const value = permissions?.[permission.key];
    return permission.type === "switch" ? value : value?.view || value?.modify;
  }).length;
}

export default function AccessLevels({ slug }) {
  const [levels, setLevels] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editingKey, setEditingKey] = useState(null);
  const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";

  useEffect(() => {
    let active = true;
    fetch(`/api/businesses/access-levels${query}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load access levels.");
        if (active) setLevels(data.accessLevels);
      })
      .catch((error) => {
        if (active) toast.error(error.message || "Unable to load access levels.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query]);

  const handleSaved = (updated) => {
    setLevels((current) => current.map((level) => (level.key === updated.key ? updated : level)));
  };

  if (loading) return <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading access levels" /></div>;
  if (!levels) return <Alert variant="destructive"><AlertTitle>Access levels could not be loaded.</AlertTitle><AlertDescription>Refresh this page and try again.</AlertDescription></Alert>;

  const editing = levels.find((level) => level.key === editingKey);
  if (editing) {
    return <EditAccessLevel level={editing} query={query} onBack={() => setEditingKey(null)} onSaved={handleSaved} />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Access levels</CardTitle>
        <CardDescription>Control what each type of team member can see and do in your business.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {levels.map((level) => (
          <div key={level.key} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-md bg-muted p-2">
                {level.locked ? <Lock className="size-4" /> : <ShieldCheck className="size-4" />}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{level.label}</p>
                  {level.locked ? (
                    <Badge variant="secondary">Full access</Badge>
                  ) : (
                    <Badge variant="outline">{countEnabled(level.permissions)} of {PERMISSIONS.length} permissions</Badge>
                  )}
                  {level.customized && <Badge variant="outline">Customized</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">{level.description}</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setEditingKey(level.key)}>
              {level.locked ? "View" : <><PenIcon className="mr-2 size-3.5" />Edit</>}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function EditAccessLevel({ level, query, onBack, onSaved }) {
  const [values, setValues] = useState(level.permissions);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const readOnly = Boolean(level.locked);
  const dirty = useMemo(() => JSON.stringify(values) !== JSON.stringify(level.permissions), [values, level.permissions]);
  const url = `/api/businesses/access-levels/${level.key.toLowerCase()}${query}`;

  useEffect(() => {
    setValues(level.permissions);
  }, [level.permissions]);

  useEffect(() => {
    if (!dirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const setSwitch = (key, checked) => setValues((current) => ({ ...current, [key]: checked }));

  // Modify implies view: ticking Modify ticks View, unticking View unticks Modify.
  const setMode = (permission, mode, checked) => {
    setValues((current) => {
      const next = { ...current[permission.key], [mode]: checked };
      const hasView = permission.modes.includes("view");
      if (mode === "modify" && checked && hasView) next.view = true;
      if (mode === "view" && !checked) next.modify = false;
      return { ...current, [permission.key]: next };
    });
  };

  const request = async (method, body) => {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to save access level.");
    return data.accessLevel;
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      onSaved(await request("PUT", { permissions: values }));
      toast.success(`${level.label} access level saved.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm(`Restore the default permissions for ${level.label}?`)) return;
    setResetting(true);
    try {
      onSaved(await request("DELETE"));
      toast.success(`${level.label} reset to defaults.`);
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

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div className="space-y-1.5">
            <Button type="button" variant="ghost" size="sm" className="-ml-2 h-8 px-2" onClick={handleBack}>
              <ArrowLeft className="mr-1 size-4" />Access levels
            </Button>
            <CardTitle>Edit access level: {level.label}</CardTitle>
            <CardDescription>{level.description}</CardDescription>
          </div>
          {!readOnly && level.customized && (
            <Button type="button" variant="outline" size="sm" disabled={resetting || saving} onClick={handleReset}>
              {resetting ? <Loader2 className="mr-2 size-4 animate-spin" /> : <RotateCcw className="mr-2 size-4" />}Reset to defaults
            </Button>
          )}
        </CardHeader>
        {readOnly && (
          <CardContent className="pt-0">
            <Alert>
              <Lock className="size-4" />
              <AlertTitle>Full access</AlertTitle>
              <AlertDescription>The Owner access level always has every permission and cannot be changed.</AlertDescription>
            </Alert>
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
                    checked={Boolean(values[permission.key])}
                    disabled={readOnly}
                    onCheckedChange={(checked) => setSwitch(permission.key, checked)}
                  />
                ) : (
                  <div className="flex shrink-0 items-center gap-5">
                    {permission.modes.map((mode) => {
                      const id = `${level.key}-${permission.key}-${mode}`;
                      return (
                        <div key={mode} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={Boolean(values[permission.key]?.[mode])}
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
          <Button type="button" variant="outline" disabled={!dirty || saving} onClick={() => setValues(level.permissions)}>Discard</Button>
          <Button type="submit" disabled={!dirty || saving}>{saving && <Loader2 className="mr-2 size-4 animate-spin" />}{saving ? "Saving..." : "Save changes"}</Button>
        </div>
      )}
    </form>
  );
}
