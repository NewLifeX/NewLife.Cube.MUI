import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './layouts/Layout';
import Login from './pages/login/Login';
import Register from './pages/register/Register';
import ForgotPassword from './pages/login/ForgotPassword';
import Activate from './pages/activate/Activate';
import Home from './pages/home/Home';
import DynamicPage from './pages/dynamic/DynamicPage';
import Profile from './pages/account/Profile';
import Security from './pages/account/Security';
import ProfileTenants from './pages/account/ProfileTenants';
import UserDetail from './pages/account/UserDetail';
import ErrorPage from './pages/error/ErrorPage';
import NotifyCenter from './pages/notify/NotifyCenter';
import RolePermission from './pages/admin/RolePermission';
import UserRole from './pages/admin/UserRole';
import FileManager from './pages/admin/FileManager';
import TenantMembers from './pages/admin/TenantMembers';
import SettingsCenter from './pages/admin/SettingsCenter';
import SpecialCenter from './pages/admin/SpecialCenter';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/activate" element={<Activate />} />
      <Route path="/" element={<Layout />}>
        <Route index element={<Navigate to="/home" replace />} />
        <Route path="home" element={<Home />} />
        <Route path="notify" element={<NotifyCenter />} />
        <Route path="profile" element={<Profile />} />
        <Route path="profile/security" element={<Security />} />
        <Route path="profile/tenants" element={<ProfileTenants />} />
        <Route path="Admin/User/Detail" element={<UserDetail />} />
        <Route path="Admin/User/Detail/:id" element={<UserDetail />} />
        <Route path="admin/roles" element={<RolePermission />} />
        <Route path="admin/users/roles" element={<UserRole />} />
        <Route path="admin/files" element={<FileManager />} />
        <Route path="admin/tenants/members" element={<TenantMembers />} />
        <Route path="admin/settings" element={<SettingsCenter />} />
        <Route path="admin/special" element={<SpecialCenter />} />
        <Route path="401" element={<ErrorPage status={401} />} />
        <Route path="403" element={<ErrorPage status={403} />} />
        <Route path="404" element={<ErrorPage status={404} />} />
        <Route path="429" element={<ErrorPage status={429} />} />
        <Route path="500" element={<ErrorPage status={500} />} />
        <Route path="503" element={<ErrorPage status={503} />} />
        <Route path="offline" element={<ErrorPage status="offline" />} />
        <Route path="*" element={<DynamicPage />} />
      </Route>
      <Route path="*" element={<ErrorPage status={404} />} />
    </Routes>
  );
}
