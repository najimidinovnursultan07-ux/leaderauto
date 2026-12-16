import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import CarPage from './pages/CarPage'
import Apply from './pages/Apply'
import { CabinetDetail, CabinetList } from './pages/Cabinet'
import Home from './pages/Home'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import ProfilePage from './pages/Profile'

// Панель управления грузится отдельно — посетителям сайта она не нужна
const AdminApp = lazy(() => import('./admin/AdminApp'))

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/cars/:slug" element={<CarPage />} />
        <Route path="/apply/:slug" element={<Apply />} />
        <Route path="/login" element={<Login />} />
        <Route path="/cabinet" element={<CabinetList />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/cabinet/:id" element={<CabinetDetail />} />
        <Route path="/admin/*" element={<Suspense fallback={null}><AdminApp /></Suspense>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  )
}
