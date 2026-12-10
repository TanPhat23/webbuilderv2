import { createRoot } from 'react-dom/client';
import { SiteNavigationProvider } from '../../../packages/site-runtime/src/elements/context/SiteNavigationContext';
import { useTable } from '../../../packages/site-runtime/src/preview/useTable';

/** Two lists of the same table on one page, plus a form, like generated page code would have. */
function Page() {
  const products = useTable('products', { orderBy: 'name', limit: 10 });
  const again = useTable('products', { orderBy: 'name', limit: 10 });
  return (
    <main>
      <p id="state">{products.loading ? 'loading' : 'ready'}|{products.rows.length}|{products.total ?? '-'}|{products.error ?? '-'}</p>
      <ul id="list">{products.rows.map((r) => <li key={String(r.id)}>{String(r.name)}</li>)}</ul>
      <p id="second">{again.rows.length}</p>
      <button id="add" onClick={async () => {
        const result = await products.insert({ name: 'Boots' });
        document.getElementById('result')!.textContent = result.ok ? 'ok' : result.error;
      }}>Add</button>
      <p id="result"></p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <SiteNavigationProvider value={{ mode: { kind: 'domain', subdomain: 'shop' }, projectId: 'proj-1', pages: [], currentPath: '/', navigate: () => undefined }}>
    <Page />
  </SiteNavigationProvider>,
);
