import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, FileText, LogOut, Menu, Moon, Sun, UserRound, X } from 'lucide-react';
import {
  RoleDefinition,
  User,
  canAccessCommitteePage,
  canAccessHistoryPage,
  hasPermission,
  hasRole,
} from '../types';
import { VaCrestLogo } from './VaCrestLogo';

export type NavTab = 'dashboard' | 'rules' | 'committee' | 'history' | 'admin';

interface NavbarProps {
  currentUser: User;
  allUsers: User[];
  roleDefinitions?: RoleDefinition[];
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  onOpenPdfModal: () => void;
  onOpenAuth: () => void;
  onSwitchUser: (user: User) => void;
  onSignOut: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  allUsers,
  roleDefinitions,
  activeTab,
  setActiveTab,
  onOpenPdfModal,
  onOpenAuth,
  onSwitchUser,
  onSignOut,
  isDarkMode,
  onToggleDarkMode,
}) => {
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const canManageUsers = hasPermission(currentUser, 'manage_users', roleDefinitions);
  const canCommittee = canAccessCommitteePage(currentUser, roleDefinitions);
  const canHistory = canAccessHistoryPage(currentUser, roleDefinitions);
  const canExportPdf =
    hasRole(currentUser, 'Admin') && hasPermission(currentUser, 'export_pdf', roleDefinitions);

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'dashboard', label: 'Overview' },
    { id: 'rules', label: 'Rules & Tools' },
    ...(canCommittee ? [{ id: 'committee' as NavTab, label: 'Committee' }] : []),
    ...(canHistory ? [{ id: 'history' as NavTab, label: 'History' }] : []),
    ...(canManageUsers ? [{ id: 'admin' as NavTab, label: 'Admin' }] : []),
  ];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleNavigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#EBE6DF] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Authentic VA Crest & Brand */}
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex shrink-0 items-center gap-3 text-left transition-opacity hover:opacity-85"
        >
          <VaCrestLogo size={32} />
          <div className="leading-none">
            <span className="block font-serif text-xl font-bold tracking-wider text-[#800020]">
              CODEX
            </span>
            <span className="hidden text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B6560] sm:block">
              Vortex Adventures
            </span>
          </div>
        </button>

        {/* Zone 2: Single-line Primary Navigation */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`whitespace-nowrap border-b-2 px-3.5 py-5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#800020] text-[#800020]'
                    : 'border-transparent text-[#444444] hover:border-[#EBE6DF] hover:text-[#1C1917]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: PDF Export + Account Menu */}
        <div className="flex shrink-0 items-center gap-2.5">
          {canExportPdf && (
            <button
              type="button"
              onClick={onOpenPdfModal}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-[#800020] bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Publish PDF</span>
            </button>
          )}

          {/* Light / Dark Mode Toggle */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDarkMode}
            title={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] text-[#800020] transition-colors hover:border-[#800020]/40 hover:bg-white"
          >
            {isDarkMode ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          {/* Account Click-Toggled Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((prev) => !prev)}
              aria-expanded={accountOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2.5 py-1.5 text-left transition-colors hover:border-[#800020]/40 hover:bg-white"
            >
              <UserRound className="h-3.5 w-3.5 shrink-0 text-[#800020]" />
              <span className="hidden max-w-[116px] truncate text-xs font-semibold text-[#1C1917] sm:inline">
                {currentUser.name}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#6B6560] transition-transform ${
                  accountOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {accountOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 rounded-sm border border-[#EBE6DF] bg-white shadow-lg"
              >
                <div className="border-b border-[#EBE6DF] px-4 py-3">
                  <p className="text-sm font-semibold text-[#1C1917]">{currentUser.name}</p>
                  <p className="truncate text-xs text-[#6B6560]">{currentUser.email}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {currentUser.roles.map((role) => (
                      <span
                        key={role}
                        className="rounded-sm border border-[#800020]/25 bg-[#800020]/5 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#800020]"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Persona Quick Switch */}
                <div className="max-h-56 overflow-y-auto px-2 py-2">
                  <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Switch Active Persona
                  </p>
                  {allUsers
                    .filter((u) => u.status === 'Active')
                    .map((user) => {
                      const isCurrent = user.id === currentUser.id;
                      return (
                        <button
                          key={user.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onSwitchUser(user);
                            setAccountOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-left text-xs transition-colors ${
                            isCurrent
                              ? 'bg-[#800020]/5 font-semibold text-[#800020]'
                              : 'text-[#444444] hover:bg-[#FAF9F7] hover:text-[#1C1917]'
                          }`}
                        >
                          <span className="truncate pr-2">{user.name}</span>
                          <span className="shrink-0 font-mono text-[10px] text-[#6B6560]">
                            {user.roles.join(' · ')}
                          </span>
                        </button>
                      );
                    })}
                </div>

                <div className="border-t border-[#EBE6DF] p-2">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      onOpenAuth();
                    }}
                    className="w-full rounded-sm px-2.5 py-1.5 text-left text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#FAF9F7]"
                  >
                    Sign in or Register account
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      onSignOut();
                    }}
                    className="inline-flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#DC2626]/5"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="rounded-sm border border-[#EBE6DF] p-1.5 text-[#444444] transition-colors hover:bg-[#FAF9F7] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-[#EBE6DF] bg-white px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`rounded-sm px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#800020]/5 text-[#800020]'
                      : 'text-[#444444] hover:bg-[#FAF9F7] hover:text-[#1C1917]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
};
