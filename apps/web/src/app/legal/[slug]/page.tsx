import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { notFound } from 'next/navigation';
export const dynamic = 'force-dynamic';

interface LegalPageProps {
  params: Promise<{ slug: string }>;
}

export default async function LegalPage({ params }: LegalPageProps) {
  const { slug } = await params;
  if (
    ![
      'terms-of-use',
      'privacy-policy',
      'community-guidelines',
      'anonymity-explainer',
      'data-retention-schedule',
      'grievance-officer',
    ].includes(slug)
  )
    notFound();
  const contentPath = path.join(process.cwd(), 'content', 'legal', `${slug}.md`);

  try {
    if (!fs.existsSync(contentPath)) {
      notFound();
    }

    const fileContents = fs.readFileSync(contentPath, 'utf8');
    const support = process.env.SUPPORT_EMAIL;
    const { data, content } = matter(fileContents);

    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 pt-8 pb-16">
        <div className="max-w-3xl mx-auto px-6">
          <div className="mb-8 border-b pb-4">
            <h1 className="text-4xl font-bold mb-2 tracking-tight">
              <a href="/">← Toru</a>
            </h1>
            <div className="text-sm text-slate-500 space-x-4">
              <span>Version: {data.version}</span>
              <span>Updated {data.effectiveDate}</span>
            </div>
          </div>
          <article className="prose prose-slate prose-lg max-w-none">
            {slug === 'grievance-officer' && (
              <section className="mt-4 bg-emerald-100 text-emerald-950 rounded-xl p-5">
                <strong>
                  Toru administrator {process.env.CAMPUS_NAME && ' · ' + process.env.CAMPUS_NAME}
                </strong>
                <p>
                  {support && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(support) ? (
                    <a className="underline break-all" href={'mailto:' + support}>
                      {support}
                    </a>
                  ) : (
                    'Use the report controls in chat. Email support is unavailable in this installation.'
                  )}
                </p>
              </section>
            )}
            {content.split('\n').map((line, i) => {
              if (line.startsWith('# '))
                return (
                  <h1 key={i} className="text-3xl font-bold mt-8 mb-4">
                    {line.replace('# ', '')}
                  </h1>
                );
              if (line.startsWith('## '))
                return (
                  <h2 key={i} className="text-2xl font-bold mt-6 mb-3">
                    {line.replace('## ', '')}
                  </h2>
                );
              if (line.startsWith('- '))
                return (
                  <li key={i} className="ml-4 mb-2">
                    {line.replace('- ', '')}
                  </li>
                );
              if (line.trim() === '') return <br key={i} />;
              if (line.startsWith('*') && line.endsWith('*'))
                return (
                  <p key={i} className="italic text-slate-600 mb-4">
                    {line.replace(/\*/g, '')}
                  </p>
                );

              const parts = line.split(/(\*\*.*?\*\*)/g);
              const formattedLine = parts.map((part, index) => {
                if (part.startsWith('**') && part.endsWith('**')) {
                  return <strong key={index}>{part.slice(2, -2)}</strong>;
                }
                return <span key={index}>{part}</span>;
              });

              return (
                <p key={i} className="mb-4 leading-relaxed">
                  {formattedLine}
                </p>
              );
            })}
          </article>
          <nav className="flex flex-wrap gap-5 mt-8 border-t pt-6 underline">
            <a href="/legal/privacy-policy">Privacy</a>
            <a href="/legal/data-retention-schedule">Retention</a>
            <a href="/legal/grievance-officer">Help and complaints</a>
          </nav>
        </div>
      </div>
    );
  } catch (error) {
    console.error(error);
    notFound();
  }
}
