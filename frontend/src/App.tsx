import { BrowserRouter, Route, Routes } from 'react-router-dom'
import CarPage from './pages/CarPage'
import Apply from './pages/Apply'
import { CabinetDetail, CabinetList } from './pages/Cabinet'
import Home from './pages/Home'
import Login from './pages/Login'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/cars/:slug" element={<CarPage />} />
        <Route path="/apply/:slug" element={<Apply />} />
        <Route path="/login" element={<Login />} />
        <Route path="/cabinet" element={<CabinetList />} />
        <Route path="/cabinet/:id" element={<CabinetDetail />} />
      </Routes>
    </BrowserRouter>
  )
}
