import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '@/i18n/LanguageContext';

export function NotFoundPage() {
  const { dict } = useLanguage();
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-surface-subtle bg-white p-8 text-center shadow-card">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy-900/5 text-navy-800">
        <Compass className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-lg font-bold text-navy-900">{dict.notFound.title}</h2>
      <p className="mt-2 text-sm text-slate-500">{dict.notFound.body}</p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {dict.notFound.returnBtn}
      </Link>
    </div>
  );
}
