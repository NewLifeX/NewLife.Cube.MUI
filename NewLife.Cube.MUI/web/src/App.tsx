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
import ErrorPage from './pages/error/ErrorPage';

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
        <Route path="profile" element={<Profile />} />
        <Route path="profile/security" element={<Security />} />
        <Route path="403" element={<ErrorPage status={403} />} />
        <Route path="404" element={<ErrorPage status={404} />} />
        <Route path="*" element={<DynamicPage />} />
      </Route>
      <Route path="*" element={<ErrorPage status={404} />} />
    </Routes>
  );
}
