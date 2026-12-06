import React from 'react';
import { SmartPhoto } from './SmartPhoto';
import { getUserInitials, resolveUserAvatarUrl } from '../lib/teacherAvatars';
import type { WcStudent, WcUser } from '../types/waliconnect';

interface UserAvatarProps {
  user:
    | Pick<WcUser, 'id' | 'nama' | 'jabatan' | 'role' | 'foto_url' | 'linked_student_id' | 'nip'>
    | null
    | undefined;
  students?: WcStudent[];
  sizeClass?: string;
  textClass?: string;
  roundedClass?: string;
  className?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  user,
  students,
  sizeClass = 'w-9 h-9',
  textClass = 'text-xs',
  roundedClass = 'rounded-full',
  className = '',
}) => {
  const avatarUrl = resolveUserAvatarUrl(user, students);
  const initials = getUserInitials(user?.nama);

  return (
    <div
      className={`${sizeClass} ${roundedClass} overflow-hidden bg-gradient-to-br from-[#7e64f2] to-[#5b3ce8] text-white font-bold flex items-center justify-center shrink-0 border border-white/80 dark:border-slate-700/80 shadow-xs ${className}`}
    >
      <SmartPhoto
        src={avatarUrl}
        alt={user?.nama || 'Foto Profil'}
        className="w-full h-full object-cover object-top"
        fallback={<span className={textClass}>{initials || 'U'}</span>}
      />
    </div>
  );
};
