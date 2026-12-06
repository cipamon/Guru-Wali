import React, { useState } from 'react';
import { Upload, Link2, RotateCcw, Image as ImageIcon } from 'lucide-react';
import { compressImageFile, normalizeExternalImageUrl } from '../lib/imageUtils';
import {
  isTeacherRole,
  resolveDefaultTeacherAvatar,
  TEACHER_PRESET_AVATARS,
} from '../lib/teacherAvatars';
import { SmartPhoto } from './SmartPhoto';
import type { UserRole } from '../types/waliconnect';

interface ProfilePhotoPickerProps {
  value: string;
  onChange: (nextUrl: string) => void;
  userId?: string;
  nama?: string;
  jabatan?: string;
  role: UserRole;
  compact?: boolean;
}

export const ProfilePhotoPicker: React.FC<ProfilePhotoPickerProps> = ({
  value,
  onChange,
  userId = 'guru',
  nama = '',
  jabatan = '',
  role,
  compact = false,
}) => {
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  const isTeacher = isTeacherRole(role);
  const autoFallback = isTeacher
    ? resolveDefaultTeacherAvatar({ id: userId, nama, jabatan, role })
    : '';
  const previewSrc = value.trim() || autoFallback;
  const isExternalLink = value.trim().length > 0 && !value.trim().startsWith('data:');

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadErr('');
    setUploading(true);
    try {
      const compressed = await compressImageFile(file, 480, 0.78);
      onChange(compressed);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center gap-3.5">
        <div className="w-16 h-16 rounded-2xl overflow-hidden bg-gradient-to-br from-[#7e64f2] to-[#5b3ce8] border-2 border-white dark:border-slate-700 shadow-sm shrink-0 flex items-center justify-center">
          <SmartPhoto
            src={previewSrc}
            alt={nama || 'Foto Profil'}
            showDriveHint={true}
            className="w-full h-full object-cover object-top"
            fallback={<ImageIcon className="w-6 h-6 text-white/80" />}
          />
        </div>

        <div className="flex-1 min-w-[200px] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Foto Profil {isTeacher ? 'Guru / Admin' : 'Akun'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {value.trim()
                  ? 'Menggunakan foto yang diunggah atau tautan.'
                  : isTeacher
                    ? 'Belum diunggah — otomatis memakai avatar default guru.'
                    : 'Opsional: unggah foto atau tempel link gambar.'}
              </p>
            </div>
            {value.trim() && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isTeacher ? 'Pakai Default Guru' : 'Hapus Foto'}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer shadow-xs">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Memproses...' : 'Unggah Foto'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  handleFileChange(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>

            <div className="relative flex-1 min-w-[180px]">
              <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={isExternalLink ? value : ''}
                onChange={(e) => onChange(e.target.value)}
                onBlur={(e) => {
                  const normalized = normalizeExternalImageUrl(e.target.value);
                  if (normalized && normalized !== e.target.value.trim()) {
                    onChange(normalized);
                  }
                }}
                placeholder="Atau tempel link URL / Google Drive foto..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {uploadErr && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{uploadErr}</p>
          )}
        </div>
      </div>

      {isTeacher && (
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
            Pilihan Avatar Default Guru (jika belum unggah foto sendiri):
          </p>
          <div className="grid grid-cols-3 gap-2">
            {TEACHER_PRESET_AVATARS.map((preset) => {
              const isSelected =
                value.trim() === preset.url || (!value.trim() && autoFallback === preset.url);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChange(preset.url)}
                  className={`flex items-center gap-2 p-1.5 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-500 ring-1 ring-blue-500/30'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-blue-300'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="w-8 h-8 rounded-lg object-cover object-top shrink-0 bg-slate-100"
                  />
                  <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200 leading-tight line-clamp-2">
                    {preset.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
