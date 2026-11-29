import { useNavigate } from 'react-router-dom'

interface HeaderProps {
  title: string
  back?: boolean
  actions?: React.ReactNode
}

function Header({ title, back = false, actions }: HeaderProps) {
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 pt-safe z-10 apple-material border-b border-outline">
      <div className="flex items-center h-14 px-margin gap-3">
        {back && (
          <button
            onClick={() => navigate(-1)}
            aria-label="Voltar"
            className="flex items-center justify-center h-11 w-11 -ml-2 rounded-full
                       text-on-surface hover:bg-surface transition duration-150 active:scale-[0.90]"
          >
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">
              arrow_back
            </span>
          </button>
        )}
        <h1 className="flex-1 text-headline-sm text-on-surface truncate">{title}</h1>
        {actions && <div className="flex items-center gap-1">{actions}</div>}
      </div>
    </header>
  )
}

export { Header }
