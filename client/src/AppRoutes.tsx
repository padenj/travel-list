import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ERROR_CODES } from './shared/constants';
import { setAuthToken, clearAuthToken, getAuthToken } from './api';
import LoginPage from './LoginPage';
import PasswordChangePage from './PasswordChangePage';
import Dashboard from './components/Dashboard';
import SystemAdminPage from './pages/SystemAdminPage';
import FamilyAdminPage from './pages/FamilyAdminPage';
import SettingsProfile from './components/SettingsProfile';
import SettingsSecurity from './components/SettingsSecurity';
import SettingsPaymentMethods from './components/SettingsPaymentMethods';
import SettingsLoyaltyPrograms from './components/SettingsLoyaltyPrograms';
import SettingsExpenseCategories from './components/SettingsExpenseCategories';
import SplitRailLayout from './components/SplitRailLayout';
import PackingListPage from './pages/PackingListPage';
import CategoryManagementPage from './pages/CategoryManagementPage';
import TemplateManager from './components/TemplateManager';
import UserDocsPage from './pages/UserDocsPage';
import { TripsPage } from './pages/TripsPage';
import { TripDetailPage } from './pages/TripDetailPage';

interface User {
  username?: string;
  token?: string;
  role?: string;
}

interface LoginData {
  error?: string;
  username?: string;
  token?: string;
  role?: string;
}

export default function AppRoutes(): React.ReactElement {
  const [user, setUser] = useState<User | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  // Check for existing token on app initialization
  useEffect(() => {
    const existingToken = getAuthToken();
    if (existingToken) {
      try {
        // Decode the JWT token to get user information
        const payload = JSON.parse(atob(existingToken.split('.')[1]));
        
        // Check if token is still valid
        if (Date.now() < payload.exp * 1000) {
          console.log('🔄 Restoring user session from existing token');
          setUser({
            username: payload.username,
            token: existingToken,
            role: payload.role
          });
        } else {
          console.log('🔒 Existing token has expired, clearing it');
          clearAuthToken();
        }
      } catch (error) {
        console.error('❌ Error decoding existing token:', error);
        clearAuthToken();
      }
    }
    setIsInitializing(false);
  }, []);
  
  function handleLogin(data: LoginData): void {
    console.log('🚀 handleLogin called with:', data);
    
    if (data.error === ERROR_CODES.PASSWORD_CHANGE_REQUIRED) {
      console.log('🔄 Setting password change required for user:', data.username);
      setUser({ username: data.username });
      setMustChangePassword(true);
    } else if (data.token) {
      console.log('✅ Login successful, setting user with token');
      setAuthToken(data.token);
      setUser(data);
      setMustChangePassword(false);
    } else {
      console.log('❌ Login failed or no token received');
    }
  }

  function handleLogout(): void {
    clearAuthToken();
    setUser(null);
    setMustChangePassword(false);
  }

  // Show password change page
  if (mustChangePassword && user && user.username) {
    return (
      <PasswordChangePage
        username={user.username}
        onChange={() => setMustChangePassword(false)}
      />
    );
  }

  // Show loading state while checking for existing authentication
  if (isInitializing) {
    return <div>Loading...</div>;
  }

  // Show login page if not authenticated
  if (!user || !user.token) {
    return <LoginPage onLogin={handleLogin} />;
  }

  // Show main app with routing
  return (
    <SplitRailLayout user={user} onLogout={handleLogout}>
      <Routes>
  <Route path="/" element={<Dashboard />} />
        <Route 
          path="/admin/system" 
          element={
            user.role === 'SystemAdmin' ? (
              <SystemAdminPage />
            ) : (
              <Navigate to="/" replace />
            )
          } 
        />
        <Route 
          path="/admin/family" 
          element={
            user.role === 'SystemAdmin' || user.role === 'FamilyAdmin' ? (
              <FamilyAdminPage />
            ) : (
              <Navigate to="/" replace />
            )
          } 
        />
        {/* Settings routes - redirect /settings to /settings/profile */}
        <Route path="/settings" element={<Navigate to="/settings/profile" replace />} />
        <Route 
          path="/settings/profile" 
          element={
            user.role === 'SystemAdmin' || user.role === 'FamilyAdmin' ? (
              <SettingsProfile />
            ) : (
              <Navigate to="/" replace />
            )
          } 
        />
        <Route 
          path="/settings/family" 
          element={
            user.role === 'SystemAdmin' || user.role === 'FamilyAdmin' ? (
              <FamilyAdminPage />
            ) : (
              <Navigate to="/" replace />
            )
          } 
        />
        <Route 
          path="/settings/security" 
          element={
            user.role === 'SystemAdmin' || user.role === 'FamilyAdmin' ? (
              <SettingsSecurity />
            ) : (
              <Navigate to="/" replace />
            )
          } 
        />
        <Route path="/settings/payment-methods" element={<SettingsPaymentMethods />} />
        <Route path="/settings/loyalty-programs" element={<SettingsLoyaltyPrograms />} />
        <Route path="/settings/expense-categories" element={<SettingsExpenseCategories />} />
        <Route 
          path="/packing-lists" 
          element={<PackingListPage />} 
        />
        <Route 
          path="/categories" 
          element={<CategoryManagementPage />} 
        />
        {/* Item management removed - handled via categories */}
          <Route 
            path="/templates" 
            element={<TemplateManager />} 
          />
        <Route 
          path="/help" 
          element={<UserDocsPage />} 
        />
        <Route 
          path="/trips" 
          element={<TripsPage />} 
        />
        <Route 
          path="/trips/:tripId" 
          element={<TripDetailPage />} 
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SplitRailLayout>
  );
}