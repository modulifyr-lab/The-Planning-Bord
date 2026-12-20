import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CheckSquare, Clock, Play, ArrowUpRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api } from '../../lib/api';
import { Badge, Button } from '../ui/Primitives';
import type { AttendanceRecord, LeaveRequest, TaskItem, TimeEntry } from '../../../server/types';

export const EmployeeHomeView: React.FC = () => {
  const { user, dataVersion, showToast } = useApp();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [clockingIn, setClockingIn] = useState(false);

  const load = useCallback(async () => {
    const [t, te, att, lv] = await Promise.all([
      api<TaskItem[]>('/api/tasks').catch(() => []),
      api<TimeEntry[]>('/api/time-entries').catch(() => []),
      api<AttendanceRecord[]>('/api/attendance').catch(() => []),
      api<LeaveRequest[]>('/api/leave-requests').catch(() => []),
    ]);
    const myName = (user?.fullName || '').toLowerCase();
    setTasks(Array.isArray(t) ? t : []);
    setTimeEntries(Array.isArray(te) ? te.slice(0, 6) : []);
    setAttendance(Array.isArray(att) ? att.slice(0, 5) : []);
    setLeaves(
      Array.isArray(lv)
        ? lv.filter((l) => !myName || l.employeeName.toLowerCase().includes(myName))
        : []
    );
  }, [user?.fullName]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const handleClockIn = async () => {
    setClockingIn(true);
    try {
      await api('/api/attendance/clock-in', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: user?.id || 0,
          employeeName: user?.fullName || 'Employee',
        }),
      });
      showToast('Clocked in successfully', 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Could not clock in', 'error');
    } finally {
      setClockingIn(false);
    }
  };

  const openTasks = tasks.filter((t) => t.status !== 'completed');
  const todayStr = new Date().toISOString().slice(0, 10);
  const clockedToday = attendance.some(
    (a) => a.date === todayStr && (!user?.fullName || a.employeeName.toLowerCase() === user.fullName.toLowerCase())
  );
  const totalLoggedHours = timeEntries.reduce((sum, e) => sum + (Number(e.hours) || 0), 0);
  const pendingLeaves = leaves.filter((l) => l.status === 'pending').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#F3F4F6] tracking-tight">My Workspace</h1>
          <p className="text-[13px] text-[#9CA3AF] mt-0.5">
            {user?.fullName || 'Team Member'} · <span className="font-mono text-xs">{user?.role || 'Employee'}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" disabled={clockingIn || clockedToday} onClick={handleClockIn}>
            <Play className="w-3.5 h-3.5" />
            {clockedToday ? 'Clocked In Today' : clockingIn ? 'Clocking In...' : 'Clock In'}
          </Button>
          <Link to="/time-tracking" className="app-button-secondary">
            Log Time
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link to="/tasks" className="glass-tier-1 rounded-[10px] p-4 hover:border-[#3B82F6]/40 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Open Tasks</span>
            <CheckSquare className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <div className="text-2xl font-semibold text-[#F3F4F6] mt-2 tabular-nums">{openTasks.length}</div>
          <div className="text-[11px] text-[#6B7280] mt-1">{tasks.length} total assigned</div>
        </Link>

        <Link to="/time-tracking" className="glass-tier-1 rounded-[10px] p-4 hover:border-[#3B82F6]/40 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Recent Logged Hours</span>
            <Clock className="w-4 h-4 text-[#34D399]" />
          </div>
          <div className="text-2xl font-semibold text-[#F3F4F6] mt-2 tabular-nums">{totalLoggedHours.toFixed(1)}h</div>
          <div className="text-[11px] text-[#6B7280] mt-1">{clockedToday ? 'Attendance recorded today' : 'Not clocked in yet'}</div>
        </Link>

        <Link to="/employees" className="glass-tier-1 rounded-[10px] p-4 hover:border-[#3B82F6]/40 transition-colors">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Leave Requests</span>
            <CalendarDays className="w-4 h-4 text-[#FBBF24]" />
          </div>
          <div className="text-2xl font-semibold text-[#F3F4F6] mt-2 tabular-nums">{pendingLeaves}</div>
          <div className="text-[11px] text-[#6B7280] mt-1">{leaves.length} total requests</div>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="glass-tier-1 rounded-[10px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">My Tasks</h2>
            <Link to="/tasks" className="text-xs text-[#60A5FA] hover:underline inline-flex items-center gap-1">
              View all <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {openTasks.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[#9CA3AF]">
                No open tasks right now.
              </div>
            ) : (
              openTasks.slice(0, 6).map((task) => (
                <div key={task.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#F3F4F6] truncate">{task.title}</div>
                    <div className="text-[11px] text-[#6B7280]">
                      {task.dueDate ? `Due ${task.dueDate}` : 'No due date'}
                    </div>
                  </div>
                  <Badge status={task.status}>{task.status}</Badge>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="glass-tier-1 rounded-[10px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Recent Leave &amp; Time</h2>
            <Link to="/attendance" className="text-xs text-[#60A5FA] hover:underline inline-flex items-center gap-1">
              Attendance <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {leaves.length === 0 && timeEntries.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[#9CA3AF]">
                No recent time logs or leave requests yet.
              </div>
            ) : (
              <>
                {leaves.slice(0, 3).map((lv) => (
                  <div key={`lv-${lv.id}`} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium text-[#F3F4F6]">{lv.type} Leave</div>
                      <div className="text-[11px] text-[#6B7280] font-mono">{lv.startDate} → {lv.endDate}</div>
                    </div>
                    <Badge status={lv.status}>{lv.status}</Badge>
                  </div>
                ))}
                {timeEntries.slice(0, 3).map((te) => (
                  <div key={`te-${te.id}`} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#F3F4F6] truncate">{te.taskTitle || te.notes || 'Logged time'}</div>
                      <div className="text-[11px] text-[#6B7280] font-mono">{te.date}</div>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[#34D399] tabular-nums">{te.hours}h</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
