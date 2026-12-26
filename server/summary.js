// Describe transactional mail without surfacing OTPs, balances or account numbers.
const kinds = [
  [
    'security',
    /data breach|security (?:alert|incident)|unauthorized|suspicious activity|fraud alert|account will be deleted|security device/i,
    'Security alert',
  ],
  [
    'access',
    /verification code|one[- ]time (?:code|passcode)|password reset|login code|sign-in request|security code|eligibility code/i,
    'Access code',
  ],
  [
    'document',
    /signature (?:requested|required)|please sign|review (?:and|&) sign|complete with docusign/i,
    'Signature requested',
  ],
  [
    'schedule',
    /appointment|reservation confirmation|your reservation|cooking class is confirmed|your tickets|event reminder|your .*showroom details|on the waitlist/i,
    'Booking',
  ],
  [
    'receipt',
    /your receipt|receipt (?:for|from)|invoice (?:is|from|for)|thanks for riding|your .* trip with uber|your .* ride with lyft/i,
    'Receipt',
  ],
  [
    'finance',
    /trade confirmation|e(?:lectronic )?statement|statement (?:is|ready|available)|your .*statement|payment (?:due|received|confirmation)|autopay reminder|direct deposit|wire transfer|credit score|tax forms|taxes due|your balance/i,
    'Account update',
  ],
  ['discussion', /^(?:Re: )?\[[^\]]+\/[^\]]+\]/i, 'Discussion'],
]
export function summarize(subject, domain) {
  const financial = {
    'americanexpress.com': /processed your payment|bill is ready|your statement/i,
    'recology.com': /recurring payment|bill available/i,
    'fidelity.com': /statements|transfer|shareholder|tax document/i,
    'schwab.com': /wire request|econfirms|stock borrow fee|request to|trade|funds|cash transfer/i,
    'alpaca.markets': /withdrawal|order (has been|was)|price alert|trade execution|dividend/i,
    'venmo.com': /paid |requests? |transfer|charged/i,
    'mercury.com': /charged|received|sent |ach |transfer|deposit|payment/i,
    'stripe.com': /payment|transfer|payout|tax form/i,
    'ramp.com': /payment|deposit|banking summary|approval needed/i,
    'redwoodcu.org': /loan application/i,
    'wellsfargo.com': /fico|credit|score/i,
    'gusto.com': /payroll|paystub|tax|paycheck/i,
    'intuit.com': /schedule k-?1|1099|w-?2|tax form|payment|invoice/i,
  }
  if (Object.hasOwn(financial, domain) && financial[domain].test(subject))
    return {
      type: 'finance',
      title:
        domain === 'alpaca.markets' && /executed/i.test(subject)
          ? 'Trade executed'
          : /schedule k-?1/i.test(subject)
            ? 'Tax document'
            : 'Account update',
    }
  if (
    /added a trusted device|sound was played on|new device is using|new sign-in|unrecognized device|new login to|sharing your real-time location|secret api key/i.test(
      subject,
    )
  )
    return { type: 'security', title: 'Account security' }
  if (
    /payment receipt|received your payment|payment has been processed|^invoice #| - invoice |your lyft bike ride/i.test(
      subject,
    )
  )
    return { type: 'receipt', title: 'Receipt' }
  if (/scheduled maintenance|linode events notification|your project .*shut down/i.test(subject))
    return { type: 'document', title: 'Service update' }
  if (/subscription renews|automatic renewal|license renewal/i.test(subject))
    return { type: 'document', title: 'Renewal' }
  if (domain === 'ring.com' && /ring is alarming/i.test(subject))
    return { type: 'security', title: 'Alarm' }
  if (domain === 'amazon.com' && /earnings report/i.test(subject))
    return { type: 'finance', title: 'Earnings report' }
  if (
    domain === 'leagueapps.com' &&
    /registration update|pickup party|awards:|team message|game reminder/i.test(subject)
  )
    return { type: 'schedule', title: 'League update' }
  if (domain === 'cursor.com' && /your plan now includes/i.test(subject))
    return { type: 'document', title: 'Plan changes' }
  if (domain === 'linkedin.com' && /you have \d+ new messages?/i.test(subject))
    return { type: 'discussion', title: 'New messages' }
  if (
    domain === 'github.com' &&
    /public key|personal access|repository transfer|security alert/i.test(subject)
  )
    return { type: 'security', title: 'Account security' }
  if (domain === 'onemedical.com' && /message from|action item|lab results/i.test(subject))
    return { type: 'document', title: 'Patient portal' }
  if (domain === 'toasttab.com' && /order/i.test(subject)) return { type: 'receipt', title: 'Order' }
  if (
    domain === 'cloudflare.com' &&
    /domain info|domain renewal|domains renewed|purchase confirmed/i.test(subject)
  )
    return { type: 'document', title: 'Domain update' }
  if (/cancel[le]+d subscription|subscription cancel[le]+d|subscription (?:has )?ended/i.test(subject))
    return { type: 'document', title: 'Subscription ended' }
  if (domain === 'calendly.com' && /^(?:reminder|confirmed|rescheduled|canceled):/i.test(subject))
    return { type: 'schedule', title: 'Calendar' }
  for (const [type, re, title] of kinds) {
    if (re.test(subject)) return { type, title }
  }
  return null
}
