"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Shield, UserPlus, CheckCircle2, XCircle } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatDateDisplay } from "@/lib/utils";

interface UserRow {
  id: string;
  name: string;
  username: string;
  phone: string | null;
  role: "ADMIN" | "STAFF";
  isActive: boolean;
}

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
  user: { name: string; username: string };
}

export default function SettingsPage() {
  const { user, lang, setLang, t } = useApp();
  const isAdmin = user?.role === "ADMIN";

  const [businessName, setBusinessName] = useState("CKR Chicken Traders");
  const [businessSubtitle, setBusinessSubtitle] = useState("Wholesale & Distribution");
  const [businessPhone, setBusinessPhone] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [costingMethod, setCostingMethod] = useState<"FIFO" | "WEIGHTED_AVERAGE">("FIFO");
  const [inventoryTrackingEnabled, setInventoryTrackingEnabled] = useState(true);

  const [users, setUsers] = useState<UserRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"ADMIN" | "STAFF">("STAFF");
  const [feedback, setFeedback] = useState<string>("");

  const load = useCallback(async () => {
    const sRes = await fetch("/api/settings");
    if (sRes.ok) {
      const { settings } = await sRes.json();
      setBusinessName(settings.businessName);
      setBusinessSubtitle(settings.businessSubtitle);
      setBusinessPhone(settings.businessPhone);
      setBusinessAddress(settings.businessAddress);
      setCostingMethod(settings.costingMethod);
      setInventoryTrackingEnabled(settings.inventoryTrackingEnabled);
    }
    if (isAdmin) {
      const [uRes, lRes] = await Promise.all([
        fetch("/api/users"),
        fetch("/api/audit-logs"),
      ]);
      if (uRes.ok) setUsers((await uRes.json()).users);
      if (lRes.ok) setLogs((await lRes.json()).logs);
    }
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback("");
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessName,
        businessSubtitle,
        businessPhone,
        businessAddress,
        costingMethod,
        inventoryTrackingEnabled,
      }),
    });
    if (res.ok) {
      setFeedback("Business & accounting settings updated.");
      load();
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback("");
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newName,
        username: newUsername,
        password: newPassword,
        roleName: newRole,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setNewName("");
      setNewUsername("");
      setNewPassword("");
      setFeedback(`User ${d.user.username} created.`);
      load();
    } else {
      setFeedback(d.error || "Failed to create user.");
    }
  };

  const toggleUser = async (u: UserRow) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, isActive: !u.isActive }),
    });
    if (res.ok) load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          {t.nav.settings}
        </h1>
        <p className="text-sm text-slate-600">
          Language preferences, inventory costing method, user access, and audit logs.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-semibold text-emerald-800"
        >
          {feedback}
        </div>
      )}

      {/* Language Preference for All Users */}
      <Card>
        <CardHeader>
          <CardTitle>App Language (ഭാഷ)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant={lang === "en" ? "default" : "outline"}
            onClick={() => setLang("en")}
          >
            English
          </Button>
          <Button
            type="button"
            variant={lang === "ml" ? "default" : "outline"}
            onClick={() => setLang("ml")}
          >
            മലയാളം (Malayalam)
          </Button>
        </CardContent>
      </Card>

      {isAdmin ? (
        <>
          {/* Accounting & Business Settings */}
          <Card>
            <CardHeader>
              <CardTitle>Business & Inventory Costing Settings</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveSettings} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="set-bname">Business Name</Label>
                    <Input
                      id="set-bname"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="set-bphone">Business Phone</Label>
                    <Input
                      id="set-bphone"
                      value={businessPhone}
                      onChange={(e) => setBusinessPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="set-baddr">Address</Label>
                    <Input
                      id="set-baddr"
                      value={businessAddress}
                      onChange={(e) => setBusinessAddress(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="set-cost">Inventory Costing Method</Label>
                    <SelectNative
                      id="set-cost"
                      value={costingMethod}
                      onChange={(e) =>
                        setCostingMethod(e.target.value as "FIFO" | "WEIGHTED_AVERAGE")
                      }
                    >
                      <option value="FIFO">FIFO (First-In, First-Out) – Recommended</option>
                      <option value="WEIGHTED_AVERAGE">Weighted Average Cost</option>
                    </SelectNative>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 cursor-pointer py-2">
                  <input
                    type="checkbox"
                    checked={inventoryTrackingEnabled}
                    onChange={(e) => setInventoryTrackingEnabled(e.target.checked)}
                    className="h-5 w-5 accent-amber-700"
                  />
                  <span className="text-sm font-semibold text-slate-800">
                    Enable strict stock tracking (prevent selling more KG than remaining stock)
                  </span>
                </label>

                <div>
                  <Button type="submit">Save Business Settings</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Users & Role Management */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-amber-700" />
                  <span>User Accounts ({users.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-slate-100"
                  >
                    <div>
                      <p className="font-semibold text-sm">{u.name}</p>
                      <p className="text-xs text-slate-500">
                        @{u.username} · <Badge>{u.role}</Badge>
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={u.isActive ? "outline" : "secondary"}
                      onClick={() => toggleUser(u)}
                    >
                      {u.isActive ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-700" /> Active
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4 text-red-600" /> Disabled
                        </>
                      )}
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-amber-700" />
                  <span>Add Staff / Admin User</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={createUser} className="space-y-3">
                  <div>
                    <Label htmlFor="nu-name">Full Name</Label>
                    <Input
                      id="nu-name"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="nu-user">Username</Label>
                      <Input
                        id="nu-user"
                        required
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="nu-role">Role</Label>
                      <SelectNative
                        id="nu-role"
                        value={newRole}
                        onChange={(e) =>
                          setNewRole(e.target.value as "ADMIN" | "STAFF")
                        }
                      >
                        <option value="STAFF">Staff</option>
                        <option value="ADMIN">Admin / Owner</option>
                      </SelectNative>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="nu-pass">Password</Label>
                    <Input
                      id="nu-pass"
                      type="password"
                      minLength={4}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full">
                    Create User
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Audit Trail */}
          <Card>
            <CardHeader>
              <CardTitle>Audit Log (Recent Changes)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {logs.map((l) => (
                  <div key={l.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{l.summary}</p>
                      <p className="text-xs text-slate-500">
                        {l.user.name} (@{l.user.username}) · {l.action} {l.entityType}
                      </p>
                    </div>
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {formatDateDisplay(l.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardContent className="p-5 text-sm text-slate-600">
            Logged in as <strong>{user?.name}</strong> ({user?.role}). Contact Owner /
            Admin to change business accounting settings or manage users.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
