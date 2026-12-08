import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingState } from '../ui/LoadingState';

/** Signed-in admins skip the login screens and go straight to the dashboard. */
export function PublicOnlyRoute({ children }: {children: React.ReactNode;}) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingState label="Restoring your session…" />;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}