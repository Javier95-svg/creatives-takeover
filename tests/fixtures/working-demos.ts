/** Two sound demos in the shape the model returns: a work tool, and a phone app in Spanish. */
export const bookly = {
  productName: 'Bookly', tagline: 'Every appointment in one place, with reminders that send themselves.', layout: 'sidebar', look: 'warm', color: '#8a3f72', icon: 'calendar',
  screens: [
    { id: 'today', label: 'Today', icon: 'home', title: 'Tuesday', subtitle: 'Chair 2, Rosewood Salon', blocks: [
      { id: 'today-stats', type: 'stats', items: [{ label: 'Bookings today', countOf: 'bookings' }, { label: 'Free slot', value: '14:15', note: '45 minutes' }, { label: 'Waiting to confirm', value: '1' }] },
      { id: 'bookings', type: 'list', title: 'Bookings', style: 'rows', filters: ['Cut', 'Colour'], items: [
        { id: 'sam', title: 'Sam Okoye', meta: '10:00, cut and finish', tag: 'Cut', value: '€38', icon: 'user', badge: { label: 'Confirmed', tone: 'good' } },
        { id: 'noor', title: 'Noor Haddad', meta: '11:30, full colour', tag: 'Colour', value: '€95', icon: 'user', badge: { label: 'Confirmed', tone: 'good' } },
        { id: 'rui', title: 'Rui Costa', meta: '15:30, cut', tag: 'Cut', value: '€32', icon: 'user', badge: { label: 'Not confirmed', tone: 'warn' }, action: { type: 'go', screen: 'client' } },
      ] },
      { id: 'today-actions', type: 'buttons', items: [{ id: 'new-booking', label: 'New booking', primary: true, action: { type: 'go', screen: 'book' } }] },
    ] },
    { id: 'book', label: 'Book', icon: 'calendar', title: 'New booking', blocks: [
      { id: 'week', type: 'schedule', title: 'This week', days: [{ label: 'Tue', slots: [{ id: 's1', time: '10:00', title: 'Sam, cut' }, { id: 's2', time: '14:15', title: 'Free' }] }, { label: 'Wed', slots: [{ id: 's3', time: '9:30', title: 'Tess, colour' }] }, { label: 'Thu', slots: [{ id: 's4', time: '12:00', title: 'Jo, cut' }] }] },
      { id: 'book-form', type: 'form', title: 'Who is coming in?', fields: [{ id: 'who', label: 'Client', kind: 'text', value: 'Lena Fischer' }, { id: 'what', label: 'Service', kind: 'select', options: ['Cut', 'Colour', 'Blow-dry'], value: 'Cut' }, { id: 'when', label: 'Time', kind: 'text', value: 'Tuesday 14:15' }], submit: 'Book it', action: { type: 'add', list: 'bookings', message: 'Booked. Lena gets a reminder on Monday.' } },
    ] },
    { id: 'client', label: 'Clients', icon: 'users', title: 'Rui Costa', blocks: [
      { id: 'rui-card', type: 'detail', title: 'Next visit', badge: { label: 'Not confirmed', tone: 'warn' }, rows: [{ label: 'When', value: 'Today, 15:30' }, { label: 'Service', value: 'Cut' }, { label: 'Phone', value: '+351 912 004 118' }] },
      { id: 'rui-buttons', type: 'buttons', items: [{ id: 'remind', label: 'Send reminder', primary: true, action: { type: 'set', target: 'rui', badge: { label: 'Reminder sent', tone: 'brand' }, message: 'Reminder sent to Rui' } }] },
      { id: 'rui-chat', type: 'chat', title: 'Messages', messages: [{ from: 'them', text: 'Can I come a bit later?' }], suggested: 'Does 16:00 work for you?', reply: 'Perfect, see you at 16:00.' },
      { id: 'visits', type: 'chart', title: 'Visits by month', points: [{ label: 'Oct', value: 2 }, { label: 'Nov', value: 1 }, { label: 'Dec', value: 3 }] },
    ] },
    { id: 'todo', label: 'Prep', icon: 'check', title: 'Before you open', blocks: [
      { id: 'prep', type: 'list', title: 'Prep list', style: 'checklist', items: [{ id: 'p1', title: 'Mix colour for Noor' }, { id: 'p2', title: 'Order more foil' }] },
      { id: 'stock', type: 'board', title: 'Orders', columns: [{ title: 'To order', cards: [{ id: 'c1', title: 'Foil, 100 m' }] }, { title: 'Ordered', cards: [{ id: 'c2', title: 'Shampoo, 5 l', meta: 'Arrives Thursday' }] }] },
    ] },
  ],
  tour: [
    { screen: 'today', target: 'bookings', title: 'Your day, on one list', body: 'No more checking three calendars. You see who is coming, for what, and who has not confirmed.' },
    { screen: 'today', target: 'new-booking', title: 'Someone calls', body: 'Press New booking while they are still on the phone.' },
    { screen: 'book', target: 'book-form', title: 'Fill the free slot', body: 'The gap at 14:15 is already chosen. Press Book it.' },
    { screen: 'today', target: 'bookings', title: 'It is on your day', body: 'Lena now sits at the top of the list, and her reminder is set.' },
    { screen: 'client', target: 'remind', title: 'Chase the one who went quiet', body: 'Press Send reminder and Rui gets a message.' },
  ],
  end: { headline: 'Your chair stays full without the phone calls.', cta: 'Get early access' },
};

export const mercado = {
  productName: 'Huerta', tagline: 'Verdura de temporada de huertos cercanos, en tu puerta.', layout: 'phone', look: 'calm', color: '#f2c230', icon: 'leaf',
  screens: [
    { id: 'tienda', label: 'Tienda', icon: 'bag', title: 'Esta semana', blocks: [
      { id: 'cestas', type: 'list', title: 'Cestas', style: 'cards', filters: ['Verdura', 'Fruta'], all: 'Todo', items: [
        { id: 'cesta-pequena', title: 'Cesta pequeña', meta: 'Para dos personas', tag: 'Verdura', value: '14 €', icon: 'leaf', action: { type: 'go', screen: 'pedido' } },
        { id: 'cesta-grande', title: 'Cesta grande', meta: 'Para cuatro personas', tag: 'Verdura', value: '23 €', icon: 'package', action: { type: 'go', screen: 'pedido' } },
        { id: 'fruta', title: 'Naranjas de Paiporta', meta: 'Caja de 5 kg', tag: 'Fruta', value: '11 €', icon: 'heart', action: { type: 'add', list: 'pedidos', item: { title: 'Naranjas de Paiporta', meta: 'Llega el jueves' }, message: 'Añadido a tus pedidos' } },
      ] },
    ] },
    { id: 'pedido', label: 'Pedir', icon: 'cart', title: 'Tu pedido', blocks: [
      { id: 'entrega', type: 'form', title: '¿Cuándo te lo llevamos?', fields: [{ id: 'que', label: 'Cesta', kind: 'select', options: ['Cesta pequeña', 'Cesta grande'], value: 'Cesta pequeña' }, { id: 'dia', label: 'Día', kind: 'text', value: 'Jueves por la tarde' }], submit: 'Confirmar pedido', action: { type: 'add', list: 'pedidos', message: 'Pedido confirmado' } },
    ] },
    { id: 'mis-pedidos', label: 'Pedidos', icon: 'truck', title: 'Mis pedidos', blocks: [
      { id: 'pedidos', type: 'list', title: 'En camino', style: 'rows', items: [{ id: 'anterior', title: 'Cesta pequeña', meta: 'Entregada el 18 de diciembre', icon: 'check', badge: { label: 'Entregada', tone: 'good' } }] },
    ] },
  ],
  tour: [
    { screen: 'tienda', target: 'cestas', title: 'Lo que hay esta semana', body: 'Ves solo lo que se ha recogido cerca de ti.' },
    { screen: 'tienda', target: 'cesta-pequena', title: 'Elige tu cesta', body: 'Pulsa la cesta pequeña para dos personas.' },
    { screen: 'pedido', target: 'entrega', title: 'Escoge el día', body: 'Pulsa Confirmar pedido cuando te venga bien.' },
    { screen: 'mis-pedidos', target: 'pedidos', title: 'Ya está en camino', body: 'Tu pedido aparece el primero de la lista.' },
  ],
  end: { headline: 'Comes de temporada sin pasar por el súper.', cta: 'Pedir la primera' },
};
