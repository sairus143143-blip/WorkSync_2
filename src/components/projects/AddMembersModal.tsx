import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, SearchXIcon } from 'lucide-react';
import type { Employee } from '../../types/employees';
import type { Position } from '../../types/organization';
import { cn } from '../../utils/cn';
import { employeeFullName } from '../../utils/employees';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { SearchInput } from '../ui/SearchInput';

interface AddMembersModalProps {
  open: boolean;
  projectName: string;
  employees: Employee[];
  positions: Position[];
  /** Employee IDs already on the project. */
  currentMemberIds: Set<string>;
  onClose: () => void;
  onSubmit: (employeeIds: string[]) => void;
}

/** Multi-select of non-member employees; employment status is not stored in the Supabase table. */
export function AddMembersModal({ open, projectName, employees, currentMemberIds, onClose, onSubmit }: AddMembersModalProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastName = useRef(projectName);
  if (open) lastName.current = projectName;

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelected(new Set());
  }, [open]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return employees
      .filter((employee) =>
        (!q || `${employeeFullName(employee)} ${employee.id} ${employee.jobTitle ?? ''} ${employee.team ?? ''}`.toLowerCase().includes(q))
      )
      .sort((a, b) => employeeFullName(a).localeCompare(employeeFullName(b)));
  }, [employees, query]);

  const reasonDisabled = (e: Employee): string | null => {
    if (currentMemberIds.has(e.id)) return 'Already a member';
    return null;
  };

  const toggle = (id: string) =>
  setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);else
    next.add(id);
    return next;
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Add Members"
      description={`Select employees to add to ${lastName.current}. Employment status is not stored in Supabase.`}
      footer={
      <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={selected.size === 0} onClick={() => onSubmit([...selected])}>
            {selected.size === 0 ? 'Add Members' : `Add ${selected.size} ${selected.size === 1 ? 'member' : 'members'}`}
          </Button>
        </>
      }>
      
      <div className="space-y-3">
        <SearchInput value={query} onChange={setQuery} label="Search employees" placeholder="Search by name, ID, title, or team…" />

        {visible.length === 0 ?
        <EmptyState icon={SearchXIcon} title="No employees found." description="Try adjusting your search or filters." className="py-8" /> :

        <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line" aria-label="Employees">
            {visible.map((e) => {
            const reason = reasonDisabled(e);
            const checked = selected.has(e.id);
            const name = employeeFullName(e);
            return (
              <li key={e.id}>
                  <label
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5',
                    reason ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-ink/[0.03]',
                    checked && 'bg-primary-soft/60'
                  )}>
                  
                    <input type="checkbox" className="sr-only" checked={checked} disabled={Boolean(reason)} onChange={() => toggle(e.id)} />
                    <span
                    aria-hidden
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors duration-150',
                      checked ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-surface'
                    )}>
                    
                      {checked && <CheckIcon className="h-3 w-3" />}
                    </span>
                    <Avatar name={name} src={e.avatar ?? undefined} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{name}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {e.jobTitle ?? '—'} · {e.team ?? '—'} · {e.id}
                      </span>
                    </span>
                    {reason && <span className="shrink-0 text-xs text-muted">{reason}</span>}
                  </label>
                </li>);

          })}
          </ul>
        }
        <p className="text-[13px] text-muted" aria-live="polite">
          {selected.size} selected
        </p>
      </div>
    </Modal>);

}