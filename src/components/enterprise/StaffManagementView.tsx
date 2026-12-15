import { Clock, ShieldCheck } from 'lucide-react';
import type { Branch, DbUser, StaffAttendanceRecord } from '../../types';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface StaffManagementViewProps {
  currentUser: DbUser;
  branches: Branch[];
  staffUsers: Array<{
    id: string;
    fullName: string;
    email: string;
    isActive: boolean;
    branchId: string | null;
    branchName: string | null;
    roleName: string | null;
  }>;
  attendance: StaffAttendanceRecord[];
  todayCat: string;
  auditLogs: Array<{
    id: string;
    userEmail: string | null;
    action: string;
    entityType: string | null;
    details: string | null;
    createdAt: string;
  }>;
  secureFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onUserUpdate: (
    userId: string,
    patch: { roleName?: string; branchId?: string | null; isActive?: boolean }
  ) => Promise<void>;
  onRefresh: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function StaffManagementView({
  currentUser,
  branches,
  staffUsers,
  attendance,
  todayCat,
  auditLogs,
  secureFetch,
  onUserUpdate,
  onRefresh,
  onSuccess,
  onError,
}: StaffManagementViewProps) {
  const isManagerOrAdmin =
    currentUser.roleName === 'admin' || currentUser.roleName === 'manager';

  const myTodayRecord = attendance.find(
    (a) => a.userId === currentUser.id && a.attendanceDate === todayCat
  );

  const handleClockAction = async (
    action: 'clock_in' | 'clock_out',
    targetUserId?: string,
    forcedStatus?: string
  ) => {
    try {
      const res = await secureFetch('/api/staff/attendance/clock', {
        method: 'POST',
        body: JSON.stringify({
          userId: targetUserId,
          action,
          status: forcedStatus,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not update attendance.');
      onSuccess(
        action === 'clock_out'
          ? 'Shift clocked out and recorded.'
          : 'Shift clocked in for today.'
      );
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Attendance update failed.');
    }
  };

  const handleDeleteUser = async (user: { id: string; fullName: string; email: string }) => {
    try {
      const res = await secureFetch(`/api/admin/users/${user.id}`, {
        method: 'DELETE',
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not delete user account.');
      onSuccess(`Removed employee account "${user.fullName}" (${user.email}).`);
      onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Account deletion failed.');
    }
  };

  const todayRows = attendance.filter((a) => a.attendanceDate === todayCat);
  const onDutyCount = todayRows.filter((a) => a.status === 'on_duty').length;

  return (
    <div className="space-y-6">
      {/* Attendance Clock & Summary */}
      <div className="bg-white border border-[#E2E5E9] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-sm">
        <div className="space-y-1">
          <div className="text-xs text-[#C8102E] font-mono font-semibold">
            Zambia Shift Date: {todayCat} (CAT)
          </div>
          <h2 className="font-display text-lg font-bold text-[#111317] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#C8102E]" />
            Employee Shift Attendance &amp; Roles
          </h2>
          <div className="text-xs text-[#5C6470] tabular-nums">
            {onDutyCount} staff currently on duty · {todayRows.length} shifts logged today
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!myTodayRecord || myTodayRecord.status !== 'on_duty' ? (
            <button
              type="button"
              onClick={() => handleClockAction('clock_in')}
              className="px-4 py-2.5 bg-[#C8102E] hover:bg-[#A60D26] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0"
            >
              Clock In My Shift
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleClockAction('clock_out')}
              className="px-4 py-2.5 bg-[#1C1F24] hover:bg-[#C8102E] text-white text-xs font-semibold rounded-sm whitespace-nowrap shrink-0 transition-colors"
            >
              Clock Out My Shift
            </button>
          )}
        </div>
      </div>

      {/* Attendance Ledger */}
      <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
        <div className="px-6 py-4 border-b border-[#E2E5E9] flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#111317]">
            Employee Attendance Register
          </h3>
          <span className="text-xs text-[#5C6470]">Live CAT timestamps</span>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
              <th className="py-3 px-4 font-semibold">Employee</th>
              <th className="py-3 px-4 font-semibold">Branch / Warehouse</th>
              <th className="py-3 px-4 font-semibold">Date</th>
              <th className="py-3 px-4 font-semibold">Clock In</th>
              <th className="py-3 px-4 font-semibold">Clock Out</th>
              <th className="py-3 px-4 font-semibold text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E5E9]">
            {attendance.map((a) => (
              <tr key={a.id} className="hover:bg-[#F8F9FA]">
                <td className="py-3 px-4">
                  <div className="font-semibold text-[#111317]">{a.fullName}</div>
                  <div className="text-xs text-[#5C6470] capitalize">
                    {a.roleName} · {a.email}
                  </div>
                </td>
                <td className="py-3 px-4 text-xs text-[#5C6470]">
                  {a.branchName || 'All Branches'}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-[#5C6470]">
                  {a.attendanceDate}
                </td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#111317]">
                  {new Date(a.clockInAt).toLocaleTimeString()}
                </td>
                <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#5C6470]">
                  {a.clockOutAt ? new Date(a.clockOutAt).toLocaleTimeString() : 'Active'}
                </td>
                <td className="py-3 px-4 text-right text-xs">
                  {isManagerOrAdmin && a.attendanceDate === todayCat ? (
                    <select
                      value={a.status}
                      onChange={(e) =>
                        handleClockAction(
                          e.target.value === 'completed' ? 'clock_out' : 'clock_in',
                          a.userId,
                          e.target.value
                        )
                      }
                      className="border border-[#E2E5E9] bg-white px-2 py-1 text-xs text-[#111317] rounded-sm"
                    >
                      <option value="on_duty">On Duty</option>
                      <option value="completed">Completed</option>
                      <option value="late">Late</option>
                      <option value="absent">Absent</option>
                    </select>
                  ) : (
                    <span
                      className={`capitalize font-semibold ${
                        a.status === 'on_duty'
                          ? 'text-[#15803D]'
                          : a.status === 'late'
                            ? 'text-[#B45309]'
                            : a.status === 'absent'
                              ? 'text-[#C8102E]'
                              : 'text-[#111317]'
                      }`}
                    >
                      {a.status.replace('_', ' ')}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Role & Branch Permissions Table (Admin & Manager) */}
      {isManagerOrAdmin && (
        <>
          <div className="bg-white border border-[#E2E5E9] overflow-x-auto rounded-sm">
            <div className="px-6 py-4 border-b border-[#E2E5E9] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#C8102E]" />
              <h3 className="font-display text-base font-bold text-[#111317]">
                Role &amp; Branch Access Permissions
              </h3>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E5E9] text-xs text-[#5C6470] text-left bg-[#F8F9FA]">
                  <th className="py-3 px-4 font-semibold">Account</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Assigned Location</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                  {currentUser.roleName === 'admin' && (
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E5E9]">
                {staffUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F8F9FA]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#111317]">{u.fullName}</div>
                      <div className="text-xs text-[#5C6470]">{u.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        disabled={currentUser.roleName !== 'admin' || u.id === currentUser.id}
                        value={u.roleName || 'customer'}
                        onChange={(e) => onUserUpdate(u.id, { roleName: e.target.value })}
                        className="border border-[#E2E5E9] px-2.5 py-1 text-xs bg-white text-[#111317] capitalize rounded-sm"
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="cashier">Cashier</option>
                        <option value="staff">Staff</option>
                        <option value="customer">Customer</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        disabled={currentUser.roleName !== 'admin'}
                        value={u.branchId || ''}
                        onChange={(e) =>
                          onUserUpdate(u.id, { branchId: e.target.value || null })
                        }
                        className="border border-[#E2E5E9] px-2.5 py-1 text-xs bg-white text-[#111317] rounded-sm"
                      >
                        <option value="">All / Unassigned</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.branchName}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={currentUser.roleName !== 'admin' || u.id === currentUser.id}
                        onClick={() => onUserUpdate(u.id, { isActive: !u.isActive })}
                        className={`text-xs font-semibold ${
                          u.isActive ? 'text-[#15803D]' : 'text-[#C8102E]'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Suspended'}
                      </button>
                    </td>
                    {currentUser.roleName === 'admin' && (
                      <td className="py-3 px-4 text-right">
                        {u.id === currentUser.id ? (
                          <span className="text-[11px] text-[#5C6470] whitespace-nowrap">
                            Current Session
                          </span>
                        ) : (
                          <ConfirmDeleteButton
                            title={`Delete ${u.fullName}`}
                            onConfirm={() => handleDeleteUser(u)}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-[#E2E5E9] p-6 rounded-sm">
            <h3 className="font-display text-base font-bold text-[#111317] mb-3">
              Security &amp; Operations Audit Trail
            </h3>
            <div className="divide-y divide-[#E2E5E9] max-h-[280px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-[#C8102E]">{log.action}</span>
                    <span className="text-[#5C6470] ml-2">
                      {log.userEmail} · {log.details}
                    </span>
                  </div>
                  <span className="font-mono text-[#5C6470] shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
