/**
 * The storefront that goes with `shopTemplate`, as page code. It reads the template's tables with
 * `useTable`, so it works on any page of a project that applied the template.
 *
 * Two things the page cannot do, and says so to its owner in `SHOP_PAGE_NOTES`: the server does not
 * check the prices a page sends, and there is no payment.
 */

export interface ShopPage {
  readonly id: "shop";
  readonly title: string;
  /** Page code: a default-exported component, as the code editor reads it. */
  readonly source: string;
}

export const SHOP_PAGE_NOTES: readonly string[] = [
  "The order total is added up by this page. The server does not check it yet, so confirm each order's amounts before you ship.",
  "There is no payment. An order is placed as pending and you collect payment yourself.",
  "Customers must be signed in to place an order.",
];

export function shopPages(options: { currency?: string } = {}): readonly ShopPage[] {
  const currency = /^[A-Z]{3}$/.test(options.currency ?? "") ? (options.currency as string) : "USD";
  return [{ id: "shop", title: "Shop", source: storefront(currency) }];
}

function storefront(currency: string): string {
  return `export default function Page() {
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState('');
  const products = useTable('products', { search, sort: 'name', limit: 24 });
  const orders = useTable('orders');
  const lines = useTable('order_items');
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
    const order = await orders.insert({ customer_name: name, email: email, shipping_address: address, total: total });
    if (!order.ok) { setMessage(order.error); return; }
    for (const line of cart) {
      const saved = await lines.insert({ order_id: order.value.id, product_id: line.id, product_name: line.name, unit_price: line.price, quantity: line.quantity });
      if (!saved.ok) { setMessage(saved.error); return; }
    }
    setCart([]);
    setMessage('Thank you! Your order is placed.');
  };
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-10">
      <h1 className="text-3xl font-semibold">Shop</h1>
      <input className="w-full max-w-sm rounded-md border px-3 py-2" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {products.rows.map((p) => (
          <div key={p.id} className="flex flex-col gap-2 rounded-lg border p-4">
            <img className="aspect-square w-full rounded-md object-cover" src={p.image} alt={p.name} />
            <span className="text-lg font-medium">{p.name}</span>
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
        <button type="button" className="rounded-md bg-primary px-4 py-2 text-primary-foreground" onClick={place}>Place order</button>
        <p>{message}</p>
      </div>
    </div>
  );
}
`;
}
