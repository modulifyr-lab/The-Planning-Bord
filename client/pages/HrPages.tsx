import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutGrid, List, Plus, Search, Ticket } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { AttendanceRecord, Employee, Invite, LeaveRequest, Tool } from '../../server/types';

export const EmployeesPage: React.FC = () => {
  const { showToast } = useApp();
  const [activeTab, setActiveTab] = useState<'employees' | 'invitations' | 'leave'>('employees');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);

  const [empModal, setEmpModal] = useState(false);
  const [empForm, setEmpForm] = useState<Partial<Employee>>({ role: 'Employee', department: 'Engineering', position: 'Software Engineer', salary: 75000 });
  const [inviteModal, setInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'Employee' });

  const load = useCallback(async () => {
    const [e, inv, lv] = await Promise.all([
      api<Employee[]>('/api/employees'),
      api<Invite[]>('/api/invites'),
      api<LeaveRequest[]>('/api/leave-requests'),
    ]);
    setEmployees(e);
    setInvites(inv);
    setLeaves(lv);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q)
    );
  }, [employees, search]);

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

  const generateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = await api<Invite>('/api/invites', { method: 'POST', body: JSON.stringify(inviteForm) });
    showToast(`Invite token generated: ${inv.token}`, 'success');
    setInviteModal(false);
    setInviteForm({ name: '', email: '', role: 'Employee' });
    await load();
  };

  const handleLeave = async (id: number, status: 'approved' | 'rejected') => {
    await api(`/api/leave-requests/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    showToast(`Leave request ${status}`, 'success');
    await load();
  };

  const initials = (name: string) =>
    name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  return (
    <div className="flex flex-col h-full">
      <div className="app-page-header">
        <div>
          <h3 className="app-page-title">Employee Directory</h3>
          <p className="app-page-subtitle">Manage employees, invitations, and leave requests.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-app-foreground-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees..." className="app-input app-input-search" />
          </div>
          <div className="flex bg-app-surface-muted p-1 rounded-xl border border-app-border">
            <button type="button" onClick={() => setViewMode('grid')} className={`px-3 py-1.5 rounded-lg text-sm ${viewMode === 'grid' ? 'bg-app-surface shadow text-app-primary' : 'text-app-foreground-muted'}`}>
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setViewMode('list')} className={`px-3 py-1.5 rounded-lg text-sm ${viewMode === 'list' ? 'bg-app-surface shadow text-app-primary' : 'text-app-foreground-muted'}`}>
              <List className="w-4 h-4" />
            </button>
          </div>
          <button type="button" onClick={() => setInviteModal(true)} className="app-button-secondary text-sm">
            <Ticket className="w-4 h-4" /> Generate Invite
          </button>
          <button
            type="button"
            onClick={() => {
              setEmpForm({ firstName: '', lastName: '', email: '', role: 'Employee', department: 'Engineering', position: 'Engineer', salary: 75000 });
              setEmpModal(true);
            }}
            className="app-button-primary text-sm"
          >
            <Plus className="w-4 h-4" /> New Employee
          </button>
        </div>
      </div>

      <div className="mb-4 border-b border-app-border">
        <nav className="-mb-px flex space-x-8">
          {([
            { id: 'employees', label: `Employees (${employees.length})` },
            { id: 'invitations', label: `Invitations (${invites.length})` },
            { id: 'leave', label: `Leave Requests (${leaves.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`py-3 px-1 border-b-2 font-medium text-sm ${activeTab === t.id ? 'border-app-primary text-app-primary' : 'border-transparent text-app-foreground-muted'}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'employees' &&
        (viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filtered.map((e) => (
              <div key={e.id} className="app-card p-6 flex flex-col">
                <div className="flex items-center space-x-4 mb-4">
                  <div className="h-12 w-12 rounded-full bg-indigo-500/20 text-app-primary flex items-center justify-center font-bold">
                    {initials(e.fullName)}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-base font-semibold truncate">{e.fullName}</h4>
                    <p className="text-xs text-app-foreground-muted truncate">{e.position}</p>
                  </div>
                </div>
                <div className="space-y-1.5 text-xs text-app-foreground-muted flex-1">
                  <div className="truncate">{e.email}</div>
                  <div>Dept: {e.department}</div>
                  <div><span className="app-badge">{e.role}</span></div>
                </div>
                <div className="mt-4 pt-3 border-t border-app-border flex justify-between items-center">
                  <span className="text-xs capitalize text-app-success font-medium">{e.status}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmpForm(e);
                      setEmpModal(true);
                    }}
                    className="text-xs font-medium text-app-primary hover:underline"
                  >
                    Edit Profile
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="app-card overflow-x-auto">
            <table className="app-table">
              <thead className="app-table-head">
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Position</th>
                  <th>Department</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id} className="app-table-row">
                    <td className="font-mono text-xs">{e.employeeId}</td>
                    <td className="font-medium">{e.fullName}</td>
                    <td>{e.position}</td>
                    <td>{e.department}</td>
                    <td className="text-xs text-app-foreground-muted">{e.email}</td>
                    <td><span className="app-badge">{e.role}</span></td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEmpForm(e);
                          setEmpModal(true);
                        }}
                        className="text-xs text-app-primary hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {activeTab === 'invitations' && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr>
                <th>Token</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Created</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {invites.map((inv) => (
                <tr key={inv.id} className="app-table-row">
                  <td className="font-mono text-xs font-bold">{inv.token}</td>
                  <td>{inv.name}</td>
                  <td>{inv.email}</td>
                  <td><span className="app-badge">{inv.role}</span></td>
                  <td>{inv.createdAt}</td>
                  <td>{inv.isUsed ? 'Used' : 'Active'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'leave' && (
        <div className="app-card overflow-x-auto">
          <table className="app-table">
            <thead className="app-table-head">
              <tr>
                <th>Employee</th>
                <th>Type</th>
                <th>Dates</th>
                <th>Reason</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {leaves.map((l) => (
                <tr key={l.id} className="app-table-row">
                  <td className="font-medium">{l.employeeName}</td>
                  <td>{l.type}</td>
                  <td className="text-xs">{l.startDate} &rarr; {l.endDate}</td>
                  <td>{l.reason}</td>
                  <td><span className="app-badge capitalize">{l.status}</span></td>
                  <td className="text-right space-x-2">
                    {l.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => handleLeave(l.id, 'approved')} className="text-xs text-green-600 font-medium hover:underline">
                          Approve
                        </button>
                        <button type="button" onClick={() => handleLeave(l.id, 'rejected')} className="text-xs text-red-500 font-medium hover:underline">
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {empModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveEmployee} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">{empForm.id ? 'Edit Employee' : 'New Employee'}</h3>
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
                <option value="CEO">CEO</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEmpModal(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Save</button>
            </div>
          </form>
        </div>
      )}

      {inviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={generateInvite} className="app-card max-w-md w-full p-6 space-y-3">
            <h3 className="app-section-title">Generate Employee Invite</h3>
            <input required placeholder="Full Name" value={inviteForm.name} onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })} />
            <input required type="email" placeholder="Email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
            <select value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
              <option value="Employee">Employee</option>
              <option value="Manager">Manager</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInviteModal(false)} className="app-button-secondary text-sm">Cancel</button>
              <button type="submit" className="app-button-primary text-sm">Create Token</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const AttendancePage: React.FC = () => {
  const { user, showToast } = useApp();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  const load = useCallback(async () => setRecords(await api<AttendanceRecord[]>('/api/attendance')), []);
  useEffect(() => { load(); }, [load]);

  const clockIn = async () => {
    await api('/api/attendance/clock-in', {
      method: 'POST',
      body: JSON.stringify({ employeeId: 1, employeeName: user?.fullName || 'Rajan Mainali' }),
    });
    showToast('Clocked in successfully', 'success');
    await load();
  };

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Attendance</h1>
          <p className="app-page-subtitle">Daily clock-in/out logs with late arrival detection.</p>
        </div>
        <button type="button" onClick={clockIn} className="app-button-primary text-sm">
          🕒 Clock In Now
        </button>
      </div>

      <div className="app-card overflow-x-auto">
        <table className="app-table">
          <thead className="app-table-head">
            <tr>
              <th>Employee</th>
              <th>Date</th>
              <th>Clock In</th>
              <th>Clock Out</th>
              <th>Hours</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id} className="app-table-row">
                <td className="font-medium">{r.employeeName}</td>
                <td>{r.date}</td>
                <td>{r.clockIn}</td>
                <td>{r.clockOut}</td>
                <td>{r.hoursWorked}h</td>
                <td><span className="app-badge capitalize">{r.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ToolsPage: React.FC = () => {
  const [tools, setTools] = useState<Tool[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);

  useEffect(() => {
    Promise.all([api<Tool[]>('/api/tools'), api<Employee[]>('/api/employees')]).then(([t, e]) => {
      setTools(t);
      setEmployees(e);
    });
  }, []);

  return (
    <div>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Tools &amp; Equipment</h1>
          <p className="app-page-subtitle">Track field equipment assignments and condition.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {tools.map((t) => (
          <div key={t.id} className="app-card p-5 space-y-2">
            <div className="flex justify-between items-start">
              <h3 className="font-semibold">{t.name}</h3>
              <span className="app-badge capitalize">{t.status}</span>
            </div>
            <p className="text-xs text-app-foreground-muted">Category: {t.typeName}</p>
            <p className="text-xs text-app-foreground-muted">Condition: {t.condition}</p>
            <p className="text-xs font-medium pt-2">
              Assigned: {employees.find((e) => e.id === t.assignedToEmployeeId)?.fullName || 'Unassigned'}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
