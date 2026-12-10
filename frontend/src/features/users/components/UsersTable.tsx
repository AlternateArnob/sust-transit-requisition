import { Pencil, Trash2, UserCheck, UserX } from "lucide-react";

import type { ApiUser } from "@/shared/api/types";
import Button from "@/shared/ui/Button";
import { TABLE_CARD_CLASS, TABLE_HEAD_CLASS } from "@/shared/ui/formStyles";
import { roleLabel } from "@/shared/utils/roleLabel";

interface UsersTableProps {
  users: ApiUser[];
  currentUserId?: string;
  onEdit: (user: ApiUser) => void;
  onActivate: (user: ApiUser) => void;
  onDeactivate: (user: ApiUser) => void;
  onDelete: (user: ApiUser) => void;
}

export default function UsersTable({
  users,
  currentUserId,
  onEdit,
  onActivate,
  onDeactivate,
  onDelete,
}: UsersTableProps) {
  return (
    <div className={TABLE_CARD_CLASS}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={TABLE_HEAD_CLASS}>
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user, index) => {
              const isActive = user.isActive;

              return (
                <tr
                  key={user.id}
                  className={`border-t border-border ${index % 2 === 1 ? "bg-surface" : "bg-white"}`}
                >
                  <td className="px-4 py-3 font-medium text-text">
                    {user.fullName ?? "—"}
                    {user.id === currentUserId && (
                      <span className="ml-2 text-xs font-normal text-text-muted">(you)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-text-muted">{user.email}</td>
                  <td className="px-4 py-3 text-text-muted">{roleLabel(user.role)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                        isActive ? "bg-success-bg text-success" : "bg-error-bg text-error"
                      }`}
                    >
                      {isActive ? "Active" : "Deactivated"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        icon={Pencil}
                        variant="secondary"
                        size="sm"
                        onClick={() => onEdit(user)}
                      >
                        Edit
                      </Button>

                      {/* Only hints: the server refuses your own account and the last Super Admin. */}
                      {user.id !== currentUserId &&
                        (isActive ? (
                          <Button
                            icon={UserX}
                            variant="secondary"
                            size="sm"
                            onClick={() => onDeactivate(user)}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            icon={UserCheck}
                            variant="secondary"
                            size="sm"
                            onClick={() => onActivate(user)}
                          >
                            Activate
                          </Button>
                        ))}

                      {user.id !== currentUserId && (
                        <Button
                          icon={Trash2}
                          variant="danger"
                          size="sm"
                          onClick={() => onDelete(user)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
