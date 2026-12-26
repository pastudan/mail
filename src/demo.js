// Fictional local mail. No demo action reaches the network.
export function demo() {
  const items = []
  const now = Date.now()
  const add = (kind, name, email, subject, snippet, hours, unread, extra = {}) => {
    const domain = email.split('@')[1].split('.').slice(-2).join('.')
    const list = kind === 'Marketing'
    const labels = ['INBOX', ...(unread ? ['UNREAD'] : [])]
    items.push({
      id: String(items.length),
      time: now - hours * 36e5,
      kind,
      name,
      email,
      domain,
      subject,
      snippet,
      labels,
      list,
      methods: list ? ['web', 'post', 'mail'] : [],
      reason: list ? 'List-Unsubscribe header' : 'Personal correspondence',
      ...extra,
    })
  }
  const people = [
    [
      'Maya Chen',
      'Design review notes',
      'I added comments to the latest round. Can we go through them this afternoon?',
      0.15,
      true,
      { thread: 'review' },
    ],
    [
      'Alex Rivera',
      'Re: Dinner on Friday',
      'That sounds perfect. I’ll make a reservation for six.',
      0.6,
      true,
    ],
    [
      'Grace Parker',
      'Re: The print proofs are ready',
      'I can drop off a set on Thursday. Which studio are you in?',
      1.3,
      false,
      { attachment: true },
    ],
    [
      'Sam Ellis',
      'Weekend plans',
      'Do you still want to head up to the lake on Saturday morning?',
      2,
      true,
      { labels: ['INBOX', 'UNREAD', 'STARRED'] },
    ],
    [
      'Sarah Kim',
      'Photos from the trip',
      'Finally got around to putting these in a shared album. Enjoy!',
      4,
      false,
      { attachment: true },
    ],
    [
      'Evan Brooks',
      'Re: Open source mail client',
      'I tried out the branch last night and left a couple of notes.',
      7,
      false,
    ],
    [
      'Nina Patel',
      'Updated floor plans',
      'Attached the files from our meeting.',
      30,
      false,
      { attachment: true },
    ],
    ['Leo Clark', 'Coffee next week?', 'How does Tuesday morning look?', 55, false],
  ]
  for (const [name, ...rest] of people)
    add('Humans', name, name.split(' ')[0].toLowerCase() + '@example.org', ...rest)
  add(
    'Humans',
    'Maya Chen',
    'maya@example.org',
    'Design review notes',
    'I’ll send the annotated version shortly.',
    16,
    false,
    { thread: 'review' },
  )
  const offers = [
    ['Juniper Kitchen', 'juniper.example', 'Friday night pasta workshops are back'],
    ['Patagonia', 'patagonia.com', 'A little more time outside'],
    ['Airbnb', 'airbnb.com', 'Your next escape is closer than you think'],
    ['The New York Times', 'nytimes.com', 'The Morning: A year in pictures'],
    ['Figma', 'figma.com', 'What’s new in Figma this month'],
    ['REI Co-op', 'rei.com', 'Save up to 40% on hiking gear'],
    ['Huckberry', 'huckberry.com', 'The gear our editors actually use'],
    ['Spotify', 'spotify.com', 'Your weekly music roundup'],
    ['United Airlines', 'united.com', 'See where your miles can take you'],
    ['Substack', 'substack.com', 'Five reads for your weekend'],
    ['Allbirds', 'allbirds.com', 'The season’s best sellers'],
    ['DoorDash', 'doordash.com', 'Dinner is covered tonight'],
    ['Strava', 'strava.com', 'Your weekly progress report'],
    ['Juniper Kitchen', 'juniper.example', 'Our favorite recipes for a crowd'],
    ['Notion', 'notion.so', 'Build your next project with us'],
  ]
  for (const [i, [name, host, sub]] of offers.entries())
    add(
      'Marketing',
      name,
      (i === 0 ? 'classes@news.' : 'news@') + host,
      sub,
      'View this newsletter in your browser.',
      i * 1.9 + 0.2,
      i % 3 !== 1,
      i === 1
        ? { methods: ['mail'] }
        : i === 2
          ? { methods: ['web'] }
          : i === 6
            ? { list: false, methods: [] }
            : {},
    )
  const update = (name, email, subject, snippet, hours, card, extra = {}) =>
    add('Updates', name, email, subject, snippet, hours, hours < 6, {
      card,
      reason: 'Transactional subject',
      ...extra,
    })
  update(
    'United Airlines',
    'receipts@united.com',
    'Your flight to Boston is booked',
    'Your flight from Chicago to Boston is confirmed.',
    0.5,
    {
      type: 'flight',
      title: 'ORD → BOS',
      detail:
        'UA432 · ' +
        new Date(now + 864e5).toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }) +
        ' · 9:35 AM',
      status: 'Itinerary',
    },
  )
  update(
    'Amazon',
    'shipment-tracking@amazon.com',
    'Your Amazon order is out for delivery',
    'USB-C charging cable and 2 other items',
    1.8,
    {
      type: 'amazon',
      title: 'Amazon',
      detail: 'USB-C charging cable and 2 other items',
      status: 'Out for delivery',
      eta: 'today',
    },
  )
  update(
    'Paper & Pine',
    'orders@paper.example',
    'A shipment from your order is on the way',
    'Your package has shipped with UPS.',
    3.4,
    {
      type: 'package',
      title: 'UPS',
      detail: '1Z999AA10123456784',
      status: 'In transit',
      eta: 'tomorrow',
    },
  )
  update(
    'FedEx',
    'tracking@fedex.com',
    'Your package has been delivered',
    'Left at the front door.',
    6,
    { type: 'package', title: 'FedEx', detail: '123456789012', status: 'Delivered' },
  )
  update(
    'Charles Schwab',
    'alerts@schwab.com',
    'Your statement is available',
    'Sign in to view your monthly statement.',
    20,
    null,
    { protectedSender: true, list: true, methods: ['web'], reason: 'Protected Schwab sender' },
  )
  update(
    'Juniper Kitchen',
    'noreply@juniper.example',
    'Pasta workshop reservation confirmed',
    'We saved you two seats at the counter.',
    35,
    null,
    { list: true, methods: ['mail'] },
  )
  update(
    'Apple',
    'receipt@apple.com',
    'Your receipt from Apple',
    'App Store purchase receipt.',
    39,
    null,
  )
  for (const [i, name] of ['Dropbox', 'Google', 'Adobe', 'Notion'].entries())
    add(
      'Terms',
      name,
      'updates@' + name.toLowerCase() + '.com',
      'Changes to our Terms of Service',
      'We’re updating our terms and privacy policy.',
      i * 3 + 1,
      false,
      { reason: 'Terms or privacy notice' },
    )
  for (let i = 0; i < 26; i++)
    add(
      'Marketing',
      'Juniper Kitchen',
      i % 2 ? 'news@juniper.example' : 'classes@news.juniper.example',
      i % 2 ? 'Cooking classes for two' : 'New arrivals in the kitchen',
      'This week at Juniper Kitchen',
      i * 60 + 72,
      false,
      { labels: [] },
    )
  return items.sort((a, b) => b.time - a.time)
}
