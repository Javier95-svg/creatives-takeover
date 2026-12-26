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

/** A money tool with every common block, used to compare the designs. */
export const latepay = {
  productName: 'LatePay', tagline: 'Friendly reminders that get freelancers paid.', layout: 'sidebar', look: 'calm', color: '#1f7a5c', icon: 'wallet',
  screens: [
    { id: 'invoices', label: 'Invoices', icon: 'file', title: 'Who still owes you', subtitle: 'Four clients are late. Two reminders go out today.', blocks: [
      { id: 'owed', type: 'stats', items: [{ label: 'Owed to you', value: '$2,610', note: 'Across 4 invoices' }, { label: 'Late', value: '3' }, { label: 'Paid this month', value: '$4,380' }] },
      { id: 'late', type: 'list', title: 'Open invoices', style: 'rows', filters: ['Late', 'Due soon'], items: [
        { id: 'alice', title: 'Alice Moreau', meta: 'Logo design, invoice 1023', tag: 'Late', value: '$850', icon: 'user', badge: { label: '12 days late', tone: 'bad' }, action: { type: 'go', screen: 'invoice' } },
        { id: 'northside', title: 'Northside Bakery', meta: 'Menu photos, invoice 1021', tag: 'Late', value: '$640', icon: 'utensils', badge: { label: '6 days late', tone: 'warn' } },
        { id: 'kemi', title: 'Kemi Adeyemi', meta: 'Website copy, invoice 1026', tag: 'Late', value: '$420', icon: 'user', badge: { label: '2 days late', tone: 'warn' } },
        { id: 'harbor', title: 'Harbor Yoga', meta: 'Class posters, invoice 1027', tag: 'Due soon', value: '$700', icon: 'heart', badge: { label: 'Due Friday', tone: 'neutral' } },
      ] },
      { id: 'owed-actions', type: 'buttons', items: [{ id: 'new-reminder', label: 'New reminder', primary: true, action: { type: 'go', screen: 'reminders' } }] },
    ] },
    { id: 'invoice', label: 'Client', icon: 'user', title: 'Alice Moreau', subtitle: 'Usually pays within a week of the first reminder.', blocks: [
      { id: 'alice-card', type: 'detail', title: 'Invoice 1023', badge: { label: '12 days late', tone: 'bad' }, rows: [{ label: 'Amount', value: '$850' }, { label: 'For', value: 'Logo design' }, { label: 'Sent', value: '2 December' }] },
      { id: 'alice-buttons', type: 'buttons', items: [{ id: 'remind', label: 'Send reminder', primary: true, action: { type: 'set', target: 'alice', badge: { label: 'Reminder sent', tone: 'good' }, message: 'Reminder sent to Alice' } }, { id: 'plan', label: 'Change wording', action: { type: 'go', screen: 'reminders' } }] },
      { id: 'alice-chat', type: 'chat', title: 'Messages', messages: [{ from: 'them', text: 'Sorry, it slipped past me. Can you resend it?' }], suggested: 'Of course, here it is again.', reply: 'Thank you, paying it now.' },
    ] },
    { id: 'reminders', label: 'Reminders', icon: 'bell', title: 'Reminders', blocks: [
      { id: 'queue', type: 'list', title: 'Going out next', style: 'cards', items: [{ id: 'q1', title: 'Friendly nudge', meta: 'Northside Bakery, today', icon: 'message', badge: { label: 'Ready', tone: 'good' } }, { id: 'q2', title: 'Second reminder', meta: 'Kemi Adeyemi, today', icon: 'clock', badge: { label: 'Ready', tone: 'good' } }, { id: 'q3', title: 'Heads up', meta: 'Harbor Yoga, Thursday', icon: 'calendar', badge: { label: 'Planned', tone: 'neutral' } }] },
      { id: 'reminder-form', type: 'form', title: 'New reminder', fields: [{ id: 'who', label: 'Client', kind: 'select', options: ['Kemi Adeyemi', 'Harbor Yoga'], value: 'Kemi Adeyemi' }, { id: 'words', label: 'Message', kind: 'longtext', value: 'Hi Kemi, a quick note that invoice 1026 is now open.' }], submit: 'Schedule it', action: { type: 'add', list: 'queue', message: 'Reminder scheduled' } },
    ] },
    { id: 'income', label: 'Income', icon: 'chart', title: 'Money in', blocks: [
      { id: 'by-month', type: 'chart', title: 'Paid by month', unit: 'dollars', points: [{ label: 'Aug', value: 2900 }, { label: 'Sep', value: 3400 }, { label: 'Oct', value: 3100 }, { label: 'Nov', value: 4020 }, { label: 'Dec', value: 4380 }] },
      { id: 'flow', type: 'board', title: 'Where each invoice is', columns: [{ title: 'Sent', cards: [{ id: 'b1', title: 'Harbor Yoga', meta: '$700' }] }, { title: 'Reminded', cards: [{ id: 'b2', title: 'Northside Bakery', meta: '$640' }] }, { title: 'Paid', cards: [{ id: 'b3', title: 'Studio Okafor', meta: '$1,200' }] }] },
    ] },
  ],
  tour: [
    { screen: 'invoices', target: 'late', title: 'See who is late', body: 'Every unpaid invoice sits on one list, with how long it has waited.' },
    { screen: 'invoices', target: 'alice', title: 'Open the oldest one', body: 'Press Alice to see what happened so far.' },
    { screen: 'invoice', target: 'remind', title: 'Send a kind reminder', body: 'Press Send reminder. The words are already written.' },
    { screen: 'reminders', target: 'reminder-form', title: 'Plan the next one', body: 'Pick a client and press Schedule it.' },
    { screen: 'reminders', target: 'queue', title: 'It goes out by itself', body: 'The new reminder waits at the top of the queue.' },
  ],
  end: { headline: 'Get paid without the awkward emails.', cta: 'Get early access' },
};

/** Every kind of depth: row pages, statuses, a view, live numbers, a prepared text and two sides. */
export const studioflow = {
  productName: 'Studioflow', tagline: 'Clients ask, you answer, everyone sees where it stands.', layout: 'sidebar', look: 'calm', color: '#7c3aed', icon: 'camera',
  sides: ['Client', 'Owner'], words: { back: 'Back', edit: 'Edit', save: 'Save', status: 'Status', search: 'Search', sort: 'Sort', empty: 'Nothing here yet', value: 'Price' },
  screens: [
    { id: 'ask', side: 'Client', label: 'Book', icon: 'calendar', title: 'Book a shoot', blocks: [
      { id: 'ask-form', type: 'form', title: 'Tell us what you need', fields: [{ id: 'name', label: 'Your name', kind: 'text', value: 'Ines Duarte' }, { id: 'kind', label: 'Shoot', kind: 'select', options: ['Portrait', 'Product'], value: 'Product' }, { id: 'budget', label: 'Budget', kind: 'number', value: '600' }], submit: 'Send request', action: { type: 'add', list: 'jobs', message: 'Request sent' } },
    ] },
    { id: 'mine', side: 'Client', label: 'Confirmed', icon: 'check', title: 'Confirmed shoots', blocks: [{ id: 'confirmed', type: 'list', title: 'On the calendar', style: 'rows', of: 'jobs', status: 'Confirmed' }] },
    { id: 'desk', side: 'Owner', label: 'Jobs', icon: 'inbox', title: 'All jobs', blocks: [
      { id: 'totals', type: 'stats', items: [{ label: 'Waiting for you', value: '2', countOf: 'jobs', status: 'Requested' }, { label: 'Booked income', value: '$1,250', sumOf: 'jobs', status: 'Confirmed' }, { label: 'Still open', value: '$1,730', sumOf: 'jobs', except: 'Confirmed' }] },
      { id: 'jobs', type: 'list', title: 'Jobs', style: 'rows', statuses: [{ label: 'Requested', tone: 'warn' }, { label: 'Quoted', tone: 'brand' }, { label: 'Confirmed', tone: 'good' }], items: [
        { id: 'lena', title: 'Lena Fischer', meta: 'Ceramics, 12 pieces', value: '$480', icon: 'camera', badge: { label: 'Requested', tone: 'warn' }, details: [{ label: 'Shoot', value: 'Product' }, { label: 'Day', value: 'Friday' }, { label: 'Place', value: 'Studio 2' }] },
        { id: 'omar', title: 'Omar Haddad', meta: 'Team portraits', value: '$1,250', icon: 'users', badge: { label: 'Confirmed', tone: 'good' }, details: [{ label: 'Shoot', value: 'Portrait' }, { label: 'Day', value: 'Monday' }, { label: 'Place', value: 'His office' }] },
        { id: 'tess', title: 'Tess Lindqvist', meta: 'Bakery menu', value: '$320', icon: 'utensils', badge: { label: 'Quoted', tone: 'brand' }, details: [{ label: 'Shoot', value: 'Product' }, { label: 'Day', value: 'Wednesday' }, { label: 'Place', value: 'The bakery' }] },
        { id: 'rafa', title: 'Rafa Molina', meta: 'New profile photo', value: '$180', icon: 'user', badge: { label: 'Requested', tone: 'warn' }, details: [{ label: 'Shoot', value: 'Portrait' }, { label: 'Day', value: 'Thursday' }, { label: 'Place', value: 'Studio 1' }] },
        { id: 'aya', title: 'Aya Mori', meta: 'Tea packaging', value: '$750', icon: 'package', badge: { label: 'Quoted', tone: 'brand' }, details: [{ label: 'Shoot', value: 'Product' }, { label: 'Day', value: 'Tuesday' }, { label: 'Place', value: 'Studio 2' }] },
      ] },
    ] },
    { id: 'reply', side: 'Owner', label: 'Replies', icon: 'message', title: 'Answer a request', blocks: [
      { id: 'writer', type: 'assist', title: 'Quote', button: 'Write the quote', list: 'jobs', text: 'Hi {title}, thank you for asking. A {Shoot} shoot on {Day} at {Place} comes to {value}, with edited photos three days later. Shall I hold the date for you?', done: { label: 'Send quote', badge: { label: 'Quoted', tone: 'brand' }, message: 'Quote sent' } },
    ] },
  ],
  tour: [
    { screen: 'ask', target: 'ask-form', title: 'A client asks', body: 'Ines fills in one short form. Press Send request.' },
    { screen: 'desk', target: 'jobs', title: 'You see it arrive', body: 'Now you are the owner, and her request is at the top.' },
    { screen: 'desk', target: 'lena', title: 'Open any job', body: 'Press Lena to see everything about her shoot.' },
    { screen: 'reply', target: 'writer', title: 'Let it write the quote', body: 'Press Write the quote and watch.' },
    { screen: 'reply', target: 'writer', title: 'Ready to send', body: 'The facts come from the job. Press Send quote.' },
  ],
  end: { headline: 'Every request answered the same day.', cta: 'Get early access' },
};
