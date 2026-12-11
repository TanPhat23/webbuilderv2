/**
 * Storefront and product detail page code for `shopTemplate`.
 *
 * Uses `useTable` for browsing products, `useRoute` for dynamic `/products/[slug]` navigation,
 * and `useAction('place-order')` so prices, stock locking, and optional payOS payment links
 * are computed atomically on the server (supporting both guests and signed-in customers).
 */

export interface ShopPage {
  readonly id: "shop" | "product";
  readonly title: string;
  readonly suggestedPath: string;
  /** Page code: a default-exported component, as the code editor reads it. */
  readonly source: string;
}

export const SHOP_PAGE_NOTES: readonly string[] = [
  "Orders run through the server's place-order action: prices are read from the database and stock is locked atomically.",
  "Both guests and signed-in customers can check out.",
  "Configure payOS in Payments to collect VND bank transfers automatically; without it, orders stay pending for manual collection.",
];

export function shopPages(options: { currency?: string } = {}): readonly ShopPage[] {
  const currency = /^[A-Z]{3}$/.test(options.currency ?? "") ? (options.currency as string) : "USD";
  return [
    { id: "shop", title: "Shop", suggestedPath: "/shop", source: storefront(currency) },
    { id: "product", title: "Product detail", suggestedPath: "/products/[slug]", source: productDetail(currency) },
  ];
}

function storefront(currency: string): string {
  return `export default function Page() {
  const route = useRoute();
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('');
  const products = useTable('products', { search, sort: 'name', limit: 24 });
  const placeOrder = useAction('place-order');
  const total = cart.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: '${currency}' }).format(value);
  const add = (p) => {
    const found = cart.find((line) => line.id === p.id);
    setCart(found ? cart.map((line) => (line.id === p.id ? { ...line, quantity: line.quantity + 1 } : line)) : [...cart, { id: p.id, name: p.name, price: Number(p.price), quantity: 1 }]);
  };
  const remove = (id) => setCart(cart.filter((line) => line.id !== id));
  const place = async () => {
    if (cart.length === 0) { setMessage('Your cart is empty.'); return; }
    setMessage('Placing your order...');
    const res = await placeOrder.run({
      customer_name: name,
      email: email,
      shipping_address: address,
      items: cart.map((line) => ({ product_id: line.id, quantity: line.quantity })),
    });
    if (!res.ok) { setMessage(res.error); return; }
    setCart([]);
    products.refresh();
    setMessage('Thank you! Your order is placed.');
  };
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-10">
      <h1 className="text-3xl font-semibold">Shop</h1>
      <input className="w-full max-w-sm rounded-md border px-3 py-2" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {products.rows.map((p) => (
          <div key={p.id} className="flex flex-col gap-2 rounded-lg border p-4">
            <img className="aspect-square w-full cursor-pointer rounded-md object-cover" src={p.image} alt={p.name} onClick={() => route.navigate('/products/' + p.slug)} />
            <span className="cursor-pointer text-lg font-medium" onClick={() => route.navigate('/products/' + p.slug)}>{p.name}</span>
            <span className="text-muted-foreground">{money(Number(p.price))}</span>
            <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground" disabled={p.stock < 1} onClick={() => add(p)}>{p.stock < 1 ? 'Sold out' : 'Add to cart'}</button>
          </div>
        ))}
      </div>
      <p className="text-muted-foreground">{products.error}</p>
      <div className="flex flex-col gap-4 rounded-lg border p-6">
        <h2 className="text-2xl font-semibold">Your cart</h2>
        {cart.map((line) => (
          <div key={line.id} className="flex items-center justify-between gap-4">
            <span>{line.name} x {line.quantity}</span>
            <span>{money(line.price * line.quantity)}</span>
            <button type="button" className="underline" onClick={() => remove(line.id)}>Remove</button>
          </div>
        ))}
        <span className="text-xl font-medium">Total {money(total)}</span>
        <input className="rounded-md border px-3 py-2" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="rounded-md border px-3 py-2" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <textarea className="rounded-md border px-3 py-2" placeholder="Shipping address" value={address} onChange={(e) => setAddress(e.target.value)} />
        <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground" disabled={placeOrder.loading} onClick={place}>{placeOrder.loading ? 'Placing...' : 'Place order'}</button>
        <p>{message}</p>
      </div>
    </div>
  );
}
`;
}

function productDetail(currency: string): string {
  return `export default function Page() {
  const route = useRoute();
  const slug = route.params.slug ?? '';
  const products = useTable('products', { where: { slug }, limit: 1 });
  const placeOrder = useAction('place-order');
  const product = products.rows[0];
  const [quantity, setQuantity] = useState(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('');
  const money = (value) => new Intl.NumberFormat(undefined, { style: 'currency', currency: '${currency}' }).format(value);
  const buy = async () => {
    if (!product) return;
    setMessage('Placing your order...');
    const res = await placeOrder.run({
      customer_name: name,
      email: email,
      shipping_address: address,
      items: [{ product_id: product.id, quantity: Number(quantity) || 1 }],
    });
    if (!res.ok) { setMessage(res.error); return; }
    products.refresh();
    setMessage('Thank you! Your order is placed.');
  };
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10">
      <button type="button" className="self-start text-sm underline" onClick={() => route.navigate('/shop')}>Back to shop</button>
      {product && (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <img className="aspect-square w-full rounded-lg object-cover" src={product.image} alt={product.name} />
          <div className="flex flex-col gap-4">
            <h1 className="text-3xl font-semibold">{product.name}</h1>
            <span className="text-2xl font-medium">{money(Number(product.price))}</span>
            <p className="text-muted-foreground">{product.description}</p>
            <span className="text-sm text-muted-foreground">{product.stock < 1 ? 'Out of stock' : product.stock + ' in stock'}</span>
            <input type="number" className="w-24 rounded-md border px-3 py-2" value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))} />
            <input className="rounded-md border px-3 py-2" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="rounded-md border px-3 py-2" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <textarea className="rounded-md border px-3 py-2" placeholder="Shipping address" value={address} onChange={(e) => setAddress(e.target.value)} />
            <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground" disabled={product.stock < 1 || placeOrder.loading} onClick={buy}>{product.stock < 1 ? 'Sold out' : 'Buy now'}</button>
            <p>{message}</p>
          </div>
        </div>
      )}
      <p className="text-muted-foreground">{products.error}</p>
    </div>
  );
}
`;
}
