import { Outlet } from 'react-router-dom'
import { useAuth } from '@/context'
import { ROLES } from '@/config/roles'
import { getNavItems } from '@/features'
import ChatWidget from '@/features/recomendacion/components/ChatWidget'
import Header from './Header'
import CartButton from './CartButton'
import Footer from './Footer'
import { useDocumentTitle } from './useDocumentTitle'

// Nombre visible: el backend decide qué campos manda; se prueban los más probables.
const displayName = (user) => user?.nombres ?? user?.nombre ?? user?.usuario ?? 'Mi cuenta'

/** Layout con cabecera y pie (la mayoría de pantallas). */
export default function MainLayout() {
  const { rol, user, isAuthenticated, logout } = useAuth()
  useDocumentTitle()

  return (
    <div className="at-app">
      <Header
        mainItems={getNavItems(rol, 'main')}
        accountItems={getNavItems(rol, 'account')}
        userName={isAuthenticated ? displayName(user) : undefined}
        onLogout={isAuthenticated ? logout : undefined}
        cartSlot={rol === ROLES.CLIENTE ? <CartButton /> : undefined}
      />
      <main id="contenido" className="at-main container">
        <Outlet />
      </main>
      {rol === ROLES.CLIENTE && <ChatWidget />}
      <Footer />
    </div>
  )
}
