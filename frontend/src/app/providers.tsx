'use client';

import React from 'react';
import { ThemeProvider } from '../context/ThemeContext';
import { AuthProvider } from '../context/AuthContext';
import { SocketProvider } from '../context/SocketContext';
import { AssistantProvider } from '../context/AssistantContext';
import AppLayout from '../components/layout/AppLayout';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SocketProvider>
          <AssistantProvider>
            <AppLayout>{children}</AppLayout>
          </AssistantProvider>
        </SocketProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
