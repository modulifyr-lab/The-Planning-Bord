import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Copy, LayoutGrid, List, Ticket, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatInviteCode } from '../lib/inviteCode';
import { getInitials } from '../lib/utils';
import { useApp } from '../context/AppContext';
import { Badge, Button, Tabs } from '../components/ui/Primitives';
import { ConfirmDialog, PermissionGate } from '../components/ui/StateComponents';
import { ErpListReport, type ErpColumn } from '../components/erp/ErpListReport';
import { ErpDrawer } from '../components/erp/ErpDrawer';
import type { AttendanceRecord, Employee, Invite, LeaveRequest, Tool } from '../../server/types';

export const EmployeesPage: React.FC = () => {
  const { showToast, hasPermission, networkStatus } = useApp();
  const [activeTab, setActiveTab] = useState<'employees' | 'invitations' | 'leave'>('employees');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LeaveRequest | null>(null);
  const [rejectLoading, setRejectLoading] = useState(false);

  const [empModal, setEmpModal] = useState(false);
  const [empForm, setEmpForm] = useState<Partial<Employee>>({ role: 'Employee', department: 'Engineering', position: 'Software Engineer', salary: 75000 });
  const [inviteModal, setInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'Employee', expiresDays: 7 });
  const [issuedCode, setIssuedCode] = useState<string | null>(null);

  const canManageUsers = hasPermission('manageUsers');
  const effectiveShareUrl =
    networkStatus?.config.mode === 'remote'
      ? networkStatus.config.remoteServerUrl
      : networkStatus?.shareUrl || '';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [e, inv, lv] = await Promise.all([
        api<Employee[]>('/api/employees'),
        api<Invite[]>('/api/invites'),
        api<LeaveRequest[]>('/api/leave-requests'),
      ]);
      setEmployees(e);
      setInvites(inv);
      setLeaves(lv);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (empForm.id) {
      await api(`/api/employees/${empForm.id}`, { method: 'PUT', body: JSON.stringify(empForm) });
      showToast('Employee updated', 'success');
    } else {
      await api('/api/employees', { method: 'POST', body: JSON.stringify(empForm) });
      showToast('Employee added', 'success');
    }
    setEmpModal(false);
    await load();
  };

  const copyInviteCode = async (token: string) => {
    const code = formatInviteCode(effectiveShareUrl, token);
    try {
      await navigator.clipboard.writeText(code);
      showToast('Invite code copied to clipboard', 'success');
    } catch {
      showToast(`Copy code: ${code}`, 'info', { durationMs: 6000 });
    }
  };

  const revokeInvite = async (id: number) => {
    try {
      await api(`/api/invites/${id}`, { method: 'DELETE' });
      showToast('Invite revoked', 'info');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Could not revoke invite', 'error');
    }
  };

  const generateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = await api<Invite>('/api/invites', { method: 'POST', body: JSON.stringify(inviteForm) });
    const fullCode = formatInviteCode(effectiveShareUrl, inv.token);
    setIssuedCode(fullCode);
    try {
      await navigator.clipboard.writeText(fullCode);
      showToast('Invite created and copied to clipboard', 'success');
    } catch {
      showToast('Invite code generated', 'success');
    }
    setInviteForm({ name: '', email: '', role: 'Employee', expiresDays: 7 });
    await load();
  };

  const handleLeave = async (id: number, status: 'approved' | 'rejected') => {
    await api(`/api/leave-requests/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    showToast(`Leave request ${status}`, status === 'approved' ? 'success' : 'info');
    await load();
  };

  const empColumns: ErpColumn<Employee>[] = [
    { key: 'id', label: 'ID', sortValue: (e) => e.employeeId, render: (e) => <span className="font-mono text-xs text-[#9CA3AF]">{e.employeeId}</span> },
    { key: 'name', label: 'Employee', sortValue: (e) => e.fullName, render: (e) => <span className="font-medium text-[#F3F4F6]">{e.fullName}</span> },
    { key: 'pos', label: 'Position', render: (e) => <span className="text-[#9CA3AF]">{e.position}</span> },
    { key: 'dept', label: 'Department', render: (e) => <span className="text-[#9CA3AF]">{e.department}</span> },
    { key: 'email', label: 'Email', render: (e) => <span className="text-xs text-[#6B7280]">{e.email}</span> },
    { key: 'role', label: 'Role', render: (e) => <Badge tone="info">{e.role}</Badge> },
    { key: 'status', label: 'Status', render: (e) => <Badge status={e.status}>{e.status.replace('_', ' ')}</Badge> },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (e) => (
        <div onClick={(ev) => ev.stopPropagation()}>
          <PermissionGate permission="manageUsers">
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setEmpForm(e);
                setEmpModal(true);
              }}
            >
              Edit
            </Button>
          </PermissionGate>
        </div>
      ),
    },
  ];

  const inviteColumns: ErpColumn<Invite>[] = [
    { key: 'token', label: 'Invite Code', render: (inv) => <span className="font-mono text-xs font-semibold text-[#F3F4F6]">{inv.token}</span> },
    { key: 'name', label: 'Name', render: (inv) => <span>{inv.name}</span> },
    { key: 'email', label: 'Email', render: (inv) => <span className="text-xs text-[#9CA3AF]">{inv.email || '—'}</span> },
    { key: 'role', label: 'Role', render: (inv) => <Badge tone="info">{inv.role}</Badge> },
    {
      key: 'expires',
      label: 'Expires',
      render: (inv) => (
        <span className="font-mono text-xs text-[#6B7280]">
          {inv.expiresAt ? new Date(inv.expiresAt).toLocaleDateString() : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (inv) => {
        const expired = Boolean(!inv.isUsed && inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now());
        if (inv.isUsed) return <Badge tone="neutral">Used{inv.usedBy ? ` · ${inv.usedBy}` : ''}</Badge>;
        if (expired) return <Badge tone="warning">Expired</Badge>;
        return <Badge tone="success">Active</Badge>;
      },
    },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (inv) => {
        const expired = Boolean(!inv.isUsed && inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now());
        return (
          <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {!inv.isUsed && !expired && (
              <Button variant="secondary" size="xs" onClick={() => copyInviteCode(inv.token)}>
                <Copy className="w-3 h-3" />
                Copy Code
              </Button>
            )}
            {canManageUsers && !inv.isUsed && (
              <Button variant="ghost" size="xs" onClick={() => revokeInvite(inv.id)} aria-label="Revoke invite">
                <Trash2 className="w-3.5 h-3.5 text-[#F87171]" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const leaveColumns: ErpColumn<LeaveRequest>[] = [
    { key: 'emp', label: 'Employee', render: (l) => <span className="font-medium text-[#F3F4F6]">{l.employeeName}</span> },
    { key: 'type', label: 'Type', render: (l) => <span className="text-[#9CA3AF]">{l.type}</span> },
    { key: 'dates', label: 'Dates', render: (l) => <span className="font-mono text-xs text-[#9CA3AF]">{l.startDate} → {l.endDate}</span> },
    { key: 'reason', label: 'Reason', render: (l) => <span className="text-xs text-[#9CA3AF]">{l.reason}</span> },
    { key: 'status', label: 'Status', render: (l) => <Badge status={l.status}>{l.status}</Badge> },
    {
      key: 'action',
      label: 'Action',
      align: 'right',
      render: (l) =>
        l.status === 'pending' ? (
          <PermissionGate permission="approveRecords">
            <div className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
              <Button variant="secondary" size="xs" onClick={() => handleLeave(l.id, 'approved')}>Approve</Button>
              <Button variant="danger" size="xs" onClick={() => setRejectTarget(l)}>Reject</Button>
            </div>
          </PermissionGate>
        ) : null,
    },
  ];

  const tabSwitcher = (
    <div className="flex items-center gap-2">
      <Tabs
        value={activeTab}
        onChange={(v) => setActiveTab(v as 'employees' | 'invitations' | 'leave')}
        items={[
          { id: 'employees', label: 'Employees', count: employees.length },
          { id: 'invitations', label: 'Invites', count: invites.length },
          { id: 'leave', label: 'Leave', count: leaves.length },
        ]}
      />
      {activeTab === 'employees' && (
        <div className="inline-flex rounded-md border border-white/[0.08] bg-[#141820] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`rounded-[5px] p-1.5 ${viewMode === 'list' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#6B7280]'}`}
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`rounded-[5px] p-1.5 ${viewMode === 'grid' ? 'bg-[#222834] text-[#F3F4F6]' : 'text-[#6B7280]'}`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div>
      {activeTab === 'employees' && (
        <ErpListReport
          title="Employee Directory"
          subtitle="Manage team profiles, invitations, and leave approvals"
          rows={employees}
          rowKey={(e) => e.id}
          columns={empColumns}
          loading={loading}
          searchPlaceholder="Search name, department, role..."
          viewSwitcher={tabSwitcher}
          headerExtra={
            <PermissionGate permission="manageUsers">
              <Button variant="secondary" size="sm" onClick={() => setInviteModal(true)}>
                <Ticket className="w-3.5 h-3.5" /> Invite Token
              </Button>
            </PermissionGate>
          }
          primaryAction={
            canManageUsers
              ? {
                  label: 'New Employee',
                  onClick: () => {
                    setEmpForm({ firstName: '', lastName: '', email: '', role: 'Employee', department: 'Engineering', position: 'Engineer', salary: 75000 });
                    setEmpModal(true);
                  },
                }
              : undefined
          }
          onRowClick={(e) => setSelectedEmp(e)}
          customContent={
            viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {employees.map((e) => (
                  <div
                    key={e.id}
                    onClick={() => setSelectedEmp(e)}
                    className="glass-tier-1 rounded-[10px] p-4 flex flex-col justify-between gap-3 cursor-pointer hover:border-white/[0.15]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-[rgba(59,130,246,0.16)] border border-[rgba(59,130,246,0.3)] text-[#60A5FA] flex items-center justify-center text-xs font-semibold shrink-0">
                        {getInitials(e.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#F3F4F6] truncate">{e.fullName}</div>
                        <div className="text-[11px] text-[#9CA3AF] truncate">{e.position}</div>
                      </div>
                    </div>
                    <div className="text-xs text-[#6B7280] space-y-1">
                      <div className="truncate">{e.email}</div>
                      <div className="flex items-center justify-between pt-1">
                        <span>{e.department}</span>
                        <Badge tone="info">{e.role}</Badge>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : undefined
          }
        />
      )}

      {activeTab === 'invitations' && (
        <ErpListReport
          title="Employee Invitations"
          subtitle="Track issued workspace onboarding tokens"
          rows={invites}
          rowKey={(i) => i.id}
          columns={inviteColumns}
          loading={loading}
          viewSwitcher={tabSwitcher}
          primaryAction={
            canManageUsers
              ? {
                  label: 'Generate Invite',
                  onClick: () => {
                    setIssuedCode(null);
                    setInviteModal(true);
                  },
                }
              : undefined
          }
        />
      )}

      {activeTab === 'leave' && (
        <ErpListReport
          title="Leave Requests"
          subtitle="Review and approve employee time-off requests"
          rows={leaves}
          rowKey={(l) => l.id}
          columns={leaveColumns}
          loading={loading}
          viewSwitcher={tabSwitcher}
        />
      )}

      <ErpDrawer
        open={Boolean(selectedEmp)}
        onClose={() => setSelectedEmp(null)}
        title={selectedEmp?.fullName || ''}
        subtitle={selectedEmp ? `${selectedEmp.employeeId} · ${selectedEmp.position}` : undefined}
        status={selectedEmp?.status}
        footer={
          selectedEmp && (
            <PermissionGate permission="manageUsers">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEmpForm(selectedEmp);
                  setEmpModal(true);
                }}
              >
                Edit Profile
              </Button>
            </PermissionGate>
          )
        }
      >
        {selectedEmp && (
          <div className="space-y-3">
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3 space-y-1">
              <div className="text-[11px] uppercase text-[#6B7280]">Department &amp; Role</div>
              <div className="text-xs font-medium text-[#F3F4F6]">{selectedEmp.department} · {selectedEmp.role}</div>
              <div className="text-xs text-[#9CA3AF]">{selectedEmp.email}</div>
            </div>
            <div className="rounded-md border border-white/[0.07] bg-[#141820] p-3">
              <div className="text-[11px] uppercase text-[#6B7280]">Hire Date</div>
              <div className="text-xs font-mono text-[#F3F4F6] mt-0.5">{selectedEmp.hireDate}</div>
            </div>
          </div>
        )}
      </ErpDrawer>

      {empModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={saveEmployee} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">{empForm.id ? 'Edit Employee' : 'New Employee'}</h3>
              <button type="button" onClick={() => setEmpModal(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="First Name" value={empForm.firstName || ''} onChange={(e) => setEmpForm({ ...empForm, firstName: e.target.value })} />
              <input required placeholder="Last Name" value={empForm.lastName || ''} onChange={(e) => setEmpForm({ ...empForm, lastName: e.target.value })} />
            </div>
            <input required type="email" placeholder="Email" value={empForm.email || ''} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} />
            <input placeholder="Position" value={empForm.position || ''} onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Department" value={empForm.department || ''} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })} />
              <select value={empForm.role || 'Employee'} onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })}>
                <option value="Employee">Employee</option>
                <option value="Manager">Manager</option>
                <option value="Finance">Finance</option>
                <option value="CEO">CEO</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setEmpModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Save</Button>
            </div>
          </form>
        </div>
      )}

      {inviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          {issuedCode ? (
            <div className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F3F4F6]">Invite Code Ready</h3>
                <button type="button" onClick={() => setInviteModal(false)} className="text-[#9CA3AF] hover:text-[#F3F4F6]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                Send this one-time code to your teammate. When they open the Setup Wizard and choose <strong>Join Team with Invite Code</strong>, they will connect automatically.
              </p>
              <div className="p-3 rounded-lg bg-[#0F1218] border border-white/[0.1] font-mono text-xs text-[#F3F4F6] break-all">
                {issuedCode}
              </div>
              {networkStatus?.config.mode === 'standalone' && !effectiveShareUrl && (
                <p className="text-[11px] text-[#FBBF24]">
                  This workstation is in Standalone mode. Enable Office LAN Host or configure a Cloud Server URL in Settings → Network &amp; Team so staff on other computers can connect.
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(issuedCode);
                      showToast('Copied invite code', 'success');
                    } catch {
                      showToast('Select and copy the code above', 'info');
                    }
                  }}
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Code
                </Button>
                <Button type="button" variant="primary" onClick={() => setInviteModal(false)}>Done</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={generateInvite} className="glass-tier-2 max-w-md w-full rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#F3F4F6]">Generate Employee Invite</h3>
              <input required placeholder="Full Name" value={inviteForm.name} onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })} />
              <input type="email" placeholder="Email (optional)" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-[11px] text-[#9CA3AF]">Assigned Role</label>
                  <select value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
                    <option value="Employee">Employee</option>
                    <option value="Manager">Manager</option>
                    <option value="Finance">Finance</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-[11px] text-[#9CA3AF]">Expires In</label>
                  <select
                    value={inviteForm.expiresDays}
                    onChange={(e) => setInviteForm({ ...inviteForm, expiresDays: Number(e.target.value) })}
                  >
                    <option value={1}>1 day</option>
                    <option value={3}>3 days</option>
                    <option value={7}>7 days</option>
                    <option value={14}>14 days</option>
                    <option value={30}>30 days</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setInviteModal(false)}>Cancel</Button>
                <Button type="submit" variant="primary">Create Invite Code</Button>
              </div>
            </form>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject Leave Request?"
        description={
          rejectTarget
            ? `Decline ${rejectTarget.employeeName}'s ${rejectTarget.type} leave (${rejectTarget.startDate} → ${rejectTarget.endDate})?`
            : ''
        }
        confirmLabel="Reject Request"
        loading={rejectLoading}
        onCancel={() => setRejectTarget(null)}
        onConfirm={async () => {
          if (!rejectTarget) return;
          setRejectLoading(true);
          try {
            await handleLeave(rejectTarget.id, 'rejected');
            setRejectTarget(null);
          } finally {
            setRejectLoading(false);
          }
        }}
      />
    </div>
  );
};

export const AttendancePage: React.FC = () => {
  const { user, showToast } = useApp();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRecords(await api<AttendanceRecord[]>('/api/attendance'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const clockIn = async () => {
    await api('/api/attendance/clock-in', {
      method: 'POST',
      body: JSON.stringify({ employeeId: user?.id || 0, employeeName: user?.fullName || 'Workspace User' }),
    });
    showToast('Clocked in successfully', 'success');
    await load();
  };

  const columns: ErpColumn<AttendanceRecord>[] = [
    { key: 'emp', label: 'Employee', render: (r) => <span className="font-medium text-[#F3F4F6]">{r.employeeName}</span> },
    { key: 'date', label: 'Date', render: (r) => <span className="font-mono text-xs text-[#9CA3AF]">{r.date}</span> },
    { key: 'in', label: 'Clock In', render: (r) => <span className="font-mono text-xs">{r.clockIn}</span> },
    { key: 'out', label: 'Clock Out', render: (r) => <span className="font-mono text-xs">{r.clockOut}</span> },
    { key: 'hrs', label: 'Hours', align: 'right', render: (r) => <span className="font-mono">{r.hoursWorked}h</span> },
    { key: 'status', label: 'Status', render: (r) => <Badge status={r.status}>{r.status.replace('_', ' ')}</Badge> },
  ];

  return (
    <ErpListReport
      title="Attendance"
      subtitle="Daily clock-in/out logs with late arrival detection"
      rows={records}
      rowKey={(r) => r.id}
      columns={columns}
      loading={loading}
      headerExtra={
        <Button variant="primary" onClick={clockIn}>
          <Clock className="w-3.5 h-3.5" /> Clock In Now
        </Button>
      }
    />
  );
};

export const ToolsPage: React.FC = () => {
  const [tools, setTools] = useState<Tool[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([api<Tool[]>('/api/tools'), api<Employee[]>('/api/employees')])
      .then(([t, e]) => {
        setTools(t);
        setEmployees(e);
      })
      .finally(() => setLoading(false));
  }, []);

  const columns: ErpColumn<Tool>[] = [
    { key: 'name', label: 'Tool', render: (t) => <span className="font-medium text-[#F3F4F6]">{t.name}</span> },
    { key: 'type', label: 'Category', render: (t) => <span className="text-[#9CA3AF]">{t.typeName}</span> },
    { key: 'cond', label: 'Condition', render: (t) => <span className="text-[#9CA3AF]">{t.condition}</span> },
    { key: 'status', label: 'Status', render: (t) => <Badge status={t.status}>{t.status}</Badge> },
    {
      key: 'assigned',
      label: 'Assigned To',
      render: (t) => (
        <span className="text-xs text-[#9CA3AF]">
          {employees.find((e) => e.id === t.assignedToEmployeeId)?.fullName || 'Unassigned'}
        </span>
      ),
    },
  ];

  return (
    <ErpListReport
      title="Tools & Equipment"
      subtitle="Track field equipment assignments and condition"
      rows={tools}
      rowKey={(t) => t.id}
      columns={columns}
      loading={loading}
    />
  );
};
