'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const TABS: { href: string; label: string; exact?: boolean }[] = [
  { href: '/produtos/boost', label: 'Visão geral', exact: true },
  { href: '/produtos/boost/produtos', label: 'Produtos' },
  { href: '/produtos/boost/pedidos', label: 'Pedidos' },
  { href: '/produtos/boost/categorias', label: 'Categorias' },
  { href: '/produtos/boost/marcas', label: 'Marcas' },
  { href: '/produtos/boost/descontos', label: 'Descontos' },
  { href: '/produtos/boost/promos-qr', label: 'Promo QR' },
  { href: '/produtos/boost/ebook-leads', label: 'Leads Ebook' },
  { href: '/produtos/boost/ebook-compras', label: 'Compras Ebook' },
  { href: '/produtos/boost/funis', label: 'Funis Ebook' },
]

export function BoostModuleNav() {
  const pathname = usePathname()

  return (
    <nav className="hub-scroll-x pb-px">
      {TABS.map((tab) => {
        const active = tab.exact
          ? pathname === tab.href
          : pathname === tab.href || pathname.startsWith(`${tab.href}/`)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold transition',
              active
                ? 'border-cyan-400 text-cyan-400'
                : 'border-transparent text-slate-500 hover:text-amber-400'
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
