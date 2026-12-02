import { features, allRoutes, getNavItems, getRouteMeta, canAccessPath } from '@/features'
import { ROLES } from '@/config/roles'

describe('registro de features', () => {
  it('cada feature cumple el contrato (name + routes con path y Component)', () => {
    for (const f of features) {
      expect(f.name).toBeTruthy()
      for (const r of f.routes) {
        expect(r.path).toMatch(/^\//)
        expect(r.Component).toBeDefined()
      }
    }
  })

  it('cada ruta declara título y un layout válido', () => {
    for (const r of allRoutes) {
      expect(r.title, r.path).toBeTruthy()
      expect([undefined, 'bare']).toContain(r.layout)
    }
  })

  it('no hay rutas duplicadas entre módulos (clave al unir el trabajo de 4 personas)', () => {
    const paths = allRoutes.map((r) => r.path)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('el menú se arma según el rol', () => {
    const visitante = getNavItems(ROLES.VISITANTE).map((i) => i.to)
    expect(visitante).toContain('/login')
    expect(visitante).not.toContain('/root/administradores')
    expect(getNavItems(ROLES.ROOT).map((i) => i.to)).toContain('/root/administradores')
    expect(getNavItems(ROLES.ADMIN, 'main').map((i) => i.to)).toEqual(['/admin/vuelos', '/admin/vuelos/realizados', '/noticias', '/admin/mensajes'])
  })
})

describe('helpers de rutas', () => {
  it('getRouteMeta resuelve rutas con parámetros', () => {
    expect(getRouteMeta('/vuelos/12').title).toBe('Detalle del vuelo')
    expect(getRouteMeta('/no-existe')).toBeUndefined()
  })
  it('canAccessPath respeta roles', () => {
    expect(canAccessPath('/perfil', ROLES.CLIENTE)).toBe(true)
    expect(canAccessPath('/admin/vuelos', ROLES.CLIENTE)).toBe(false)
    expect(canAccessPath('/perfil', ROLES.VISITANTE)).toBe(false)
  })
})

describe('módulos del Sprint 2 y 3 en el menú y en los permisos', () => {
  const to = (rol, area) => getNavItems(rol, area).map((i) => i.to)

  it('el cliente ve viajes, check-in, noticias y mensajes; la billetera va en su cuenta', () => {
    expect(to(ROLES.CLIENTE, 'main')).toEqual(expect.arrayContaining(['/mis-viajes', '/check-in', '/noticias', '/mensajes']))
    expect(to(ROLES.CLIENTE, 'account')).toContain('/billetera')
  })

  it('el visitante solo ve el check-in rápido (público): no compra ni escribe mensajes', () => {
    const main = to(ROLES.VISITANTE, 'main')
    expect(main).toContain('/check-in')
    for (const p of ['/mis-viajes', '/noticias', '/mensajes']) expect(main).not.toContain(p)
  })

  it('root y administrador no compran ni usan billetera ni tiquetes (SRS Usuarios RF05 y RF11)', () => {
    for (const rol of [ROLES.ADMIN, ROLES.ROOT]) {
      for (const p of ['/comprar/1', '/carrito', '/mis-viajes', '/billetera', '/tiquetes/4', '/tiquetes/4/check-in', '/mensajes']) {
        expect(canAccessPath(p, rol), `${rol} ${p}`).toBe(false)
      }
    }
  })

  it('el check-in rápido es público para visitantes y clientes, pero no para el administrador; la ficha del tiquete es solo del cliente', () => {
    expect(canAccessPath('/check-in', ROLES.VISITANTE)).toBe(true)
    expect(canAccessPath('/check-in', ROLES.CLIENTE)).toBe(true)
    expect(canAccessPath('/check-in', ROLES.ADMIN)).toBe(false)
    expect(canAccessPath('/tiquetes/4', ROLES.VISITANTE)).toBe(false)
    expect(canAccessPath('/tiquetes/4', ROLES.CLIENTE)).toBe(true)
  })

  it('el administrador ve noticias, mensajes y las pantallas de vuelos (incluida la de afectados); el cliente no', () => {
    expect(canAccessPath('/noticias', ROLES.ADMIN)).toBe(true)
    for (const p of ['/admin/mensajes', '/admin/vuelos/realizados', '/admin/vuelos/5/editar', '/admin/vuelos/5/cancelar', '/admin/vuelos/5/afectados']) {
      expect(canAccessPath(p, ROLES.ADMIN), p).toBe(true)
      expect(canAccessPath(p, ROLES.CLIENTE), p).toBe(false)
    }
  })

  it('las rutas estáticas de vuelos se resuelven a su pantalla y no a "/admin/vuelos/:id"', () => {
    expect(getRouteMeta('/admin/vuelos/realizados').title).toBe('Vuelos realizados')
    expect(getRouteMeta('/admin/vuelos/7/editar').title).toBe('Editar vuelo')
    expect(getRouteMeta('/admin/vuelos/7/afectados').title).toBe('Pasajeros afectados')
    expect(getRouteMeta('/admin/vuelos/7').title).toBe('Consultar vuelo')
  })

  it('recomendación y chatbot existen en este sprint (Iteración 4, F1-24/F1-25)', () => {
    expect(getRouteMeta('/recomendaciones')?.title).toBe('Recomendados para ti')
    expect(getRouteMeta('/chatbot')?.title).toBe('Asistente de vuelo')
  })
})
