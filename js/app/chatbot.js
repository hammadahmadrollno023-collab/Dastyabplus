'use strict';
/**
 * DastyabPlus Floating FAQ Assistant (English Only, Auth-Gated)
 * - Hidden on auth pages and whenever the user is logged out.
 * - 55+ DastyabPlus-specific FAQs with single-keyword, partial, and typo-tolerant matching.
 * - Handles greetings (including "hi + keyword") and farewells in English only.
 */
(function () {
  if (window.__dpChatbotLoaded) return;
  window.__dpChatbotLoaded = true;

  const FALLBACK_MSG = 'I can help with questions about this website. Please ask about account, features, or support.';
  const GREETING_MSG = 'Hi! 👋 Welcome! How can I help you today? You can ask me about website features, your account, or support.';
  const HOW_ARE_YOU_MSG = "Hi! I'm doing great. How can I help you today?";
  const BYE_MSG = "Goodbye! 👋 Thanks for visiting. I'm here if you need any help.";

  const GREETING_WORDS = [
    'hi', 'hello', 'hey', 'heyy', 'hii', 'hiii', 'hiiii', 'hlo', 'helo',
    'salam', 'salaam', 'assalam', 'assalamualaikum', 'assalam o alaikum', 'aoa',
    'good morning', 'good afternoon', 'good evening', 'whats up', "what's up", 'sup',
    'kya haal hai', 'kya hal hai', 'kaise ho', 'kese ho', 'kya haal'
  ];
  const BYE_WORDS = ['bye', 'goodbye', 'good bye', 'allah hafiz', 'khuda hafiz', 'see you', 'cya', 'take care'];

  // 56 DastyabPlus-specific FAQs across 7 categories (English only)
  const FAQS = [
    // 1. Greetings / General (6)
    {
      id: 'greet_hello',
      cat: 'Greetings',
      q: 'How do I start chatting with the assistant?',
      kw: ['start', 'welcome', 'greet', 'bot', 'assistant'],
      a: GREETING_MSG,
      rel: ['How to use this website?', 'I have an account issue', 'I want support']
    },
    {
      id: 'greet_about',
      cat: 'Greetings',
      q: 'What is DastyabPlus?',
      kw: ['dastyabplus', 'dastyab', 'website', 'platform', 'about', 'what is this'],
      a: 'DastyabPlus.pk is a local home and professional services marketplace in Pakistan. Customers can book verified pros, pay securely via Escrow, and providers can manage gigs and earnings.',
      rel: ['How to use this website?', 'What payment methods are supported?', 'How does Escrow work?']
    },
    {
      id: 'greet_thanks',
      cat: 'Greetings',
      q: 'Thank you / Appreciation',
      kw: ['thanks', 'thank you', 'thankyou', 'thx', 'shukriya', 'jazakallah', 'nice', 'helpful'],
      a: "You're very welcome! 😊 Let me know if you need help with bookings, payments, or your account.",
      rel: ['How to book a service?', 'How does Escrow work?', 'I want support']
    },
    {
      id: 'greet_cities',
      cat: 'Greetings',
      q: 'Which cities does DastyabPlus cover?',
      kw: ['city', 'cities', 'lahore', 'karachi', 'islamabad', 'rawalpindi', 'location', 'area', 'pakistan'],
      a: 'DastyabPlus operates across major Pakistani cities including Lahore, Karachi, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, and more. Use the city filter or Map View to find pros near you.',
      rel: ['How do I filter services by city?', 'How do I use Map View?']
    },
    {
      id: 'greet_categories',
      cat: 'Greetings',
      q: 'What types of services are available?',
      kw: ['categories', 'category', 'services', 'plumber', 'electrician', 'ac', 'cleaning', 'repair', 'tutor'],
      a: 'You can browse 30+ service categories including Plumbing, Electrical, AC Repair, Home Cleaning, Carpentry, Painting, IT Support, Tutoring, Beauty, and Appliance Repair.',
      rel: ['How to use this website?', 'How to book a service?']
    },
    {
      id: 'greet_hours',
      cat: 'Greetings',
      q: 'When is DastyabPlus available?',
      kw: ['hours', 'timing', 'time', '24/7', 'open', 'available', 'availability'],
      a: 'DastyabPlus.pk is available 24/7 online for browsing, booking, and escrow payments. Individual service providers operate according to their scheduled availability.',
      rel: ['How to book a service?', 'I want support']
    },

    // 2. Account / Login / Signup / Password / Profile (10)
    {
      id: 'acc_login',
      cat: 'Account',
      q: 'How do I log in to my account?',
      kw: ['login', 'log in', 'signin', 'sign in', 'enter account', "can't login", 'login issue', 'login problem'],
      a: 'Click "Log in" in the top-right header, enter your registered email and password, and submit. You can also sign in with Google or Facebook if configured.',
      rel: ['How do I reset my password?', 'Why did my login fail?', 'How do I create an account?']
    },
    {
      id: 'acc_signup',
      cat: 'Account',
      q: 'How do I create a new account?',
      kw: ['signup', 'sign up', 'register', 'create account', 'new account', 'join', 'join free'],
      a: 'Click "Join Free" in the header, enter your full name (4–30 letters), valid email, 11-digit Pakistani mobile number (03XXXXXXXXX), and an 8+ character password.',
      rel: ['How do I log in to my account?', 'How do I become a Service Provider?']
    },
    {
      id: 'acc_password',
      cat: 'Account',
      q: 'How do I reset a forgotten password?',
      kw: ['password', 'forgot password', 'reset password', 'change password', 'pass', 'forgot', 'reset'],
      a: 'On the Login page, click "Forgot password?", enter your registered email, and follow the reset link sent to you (valid for 30 minutes).',
      rel: ['How do I log in to my account?', 'Why did my login fail?']
    },
    {
      id: 'acc_profile',
      cat: 'Account',
      q: 'How do I update my profile or photo?',
      kw: ['profile', 'update profile', 'edit profile', 'avatar', 'photo', 'picture', 'name'],
      a: 'Open the Profile tab from the navigation bar or side menu to update your display name and upload or remove your profile photo.',
      rel: ['How do I switch between User Mode and Provider Mode?', 'How do I delete my account?']
    },
    {
      id: 'acc_delete',
      cat: 'Account',
      q: 'How can I delete or deactivate my account?',
      kw: ['delete', 'delete account', 'deactivate', 'remove account', 'close account'],
      a: 'To deactivate or delete your account, please make sure you have no active escrow bookings and contact DastyabPlus support through the Inbox or support desk.',
      rel: ['I want support', 'How is my data protected?']
    },
    {
      id: 'acc_mode_toggle',
      cat: 'Account',
      q: 'How do I switch between User Mode and Provider Mode?',
      kw: ['switch', 'toggle', 'mode', 'user mode', 'provider mode', 'go back', 'switch mode'],
      a: 'Once registered as a Service Provider, use the "User Mode | Provider Mode" toggle pill in the fixed top header (or the side drawer button) to switch anytime.',
      rel: ['How do I become a Service Provider?', 'Why is the mode toggle not visible?']
    },
    {
      id: 'acc_become_provider',
      cat: 'Account',
      q: 'How do I become a Service Provider?',
      kw: ['become provider', 'become a service provider', 'provider', 'sell', 'offer service', 'freelancer', 'cnic'],
      a: 'Click "Become a Service Provider" in the header or menu, complete your personal & CNIC details (Section A), and publish your service gig (Section B).',
      rel: ['How do I switch between User Mode and Provider Mode?', 'How do I create or edit my gig?']
    },
    {
      id: 'acc_logout',
      cat: 'Account',
      q: 'How do I log out?',
      kw: ['logout', 'log out', 'sign out', 'signout', 'exit'],
      a: 'Open the side menu (hamburger icon on the top-left) and click "Logout" at the bottom of the menu.',
      rel: ['How do I log in to my account?']
    },
    {
      id: 'acc_social',
      cat: 'Account',
      q: 'Can I sign in with Google or Facebook?',
      kw: ['google', 'facebook', 'social', 'oauth', 'social login'],
      a: 'Yes! On the Login or Sign Up page, use the Google or Facebook sign-in buttons when enabled on the server.',
      rel: ['How do I log in to my account?', 'How do I create an account?']
    },
    {
      id: 'acc_issue',
      cat: 'Account',
      q: 'I have an account issue',
      kw: ['account issue', 'account problem', 'account', 'locked', 'disabled', 'suspended'],
      a: 'If your account is disabled, locked after too many login attempts, or needs verification help, wait 15 minutes for rate limits or contact DastyabPlus support.',
      rel: ['Why did my login fail?', 'How do I reset my password?', 'I want support']
    },

    // 3. How to Use Website / Dashboard / Features (12)
    {
      id: 'use_steps',
      cat: 'How to Use',
      q: 'How to use this website?',
      kw: ['how to use', 'guide', 'tutorial', 'steps', 'step by step', 'usage', 'how it works', 'features'],
      a: '1) Browse or search services by city/category. 2) Open a provider gig and click Book Now. 3) Pay securely via JazzCash, Easypaisa, Bank, or Card into Escrow. 4) Approve completed work to release payment.',
      rel: ['How to book a service?', 'How does Escrow work?', 'What payment methods are supported?']
    },
    {
      id: 'use_book',
      cat: 'How to Use',
      q: 'How to book a service?',
      kw: ['book', 'booking', 'order', 'hire', 'schedule service', 'book now'],
      a: 'Open any service card, click "Book Now", choose your preferred date, enter your address and notes, and confirm. The secure checkout screen opens immediately.',
      rel: ['What payment methods are supported?', 'What is Urgent Priority booking?', 'How do I cancel a booking?']
    },
    {
      id: 'use_urgent',
      cat: 'How to Use',
      q: 'What is Urgent Priority booking?',
      kw: ['urgent', 'priority', 'fast', 'emergency', 'urgent fee'],
      a: 'Enabling the "Urgent" toggle during booking flags your request for priority handling and adds a flat Rs 500 urgent priority fee to the order total.',
      rel: ['How to book a service?', 'How is pricing calculated?']
    },
    {
      id: 'use_search',
      cat: 'How to Use',
      q: 'How do I search or filter services?',
      kw: ['search', 'filter', 'find', 'sort', 'rating', 'price filter', 'command'],
      a: 'Use the search bar on the Browse screen (or press Ctrl+K) to search by skill or provider name, and filter by category, city, max price, or minimum rating.',
      rel: ['How do I filter services by city?', 'How do I use Map View?']
    },
    {
      id: 'use_city_filter',
      cat: 'How to Use',
      q: 'How do I filter services by city?',
      kw: ['city filter', 'near me', 'local', 'change city'],
      a: 'Select your city from the city dropdown on the Browse screen to view providers operating in your area.',
      rel: ['How do I use Map View?', 'Which cities does DastyabPlus cover?']
    },
    {
      id: 'use_map',
      cat: 'How to Use',
      q: 'How do I use Map View?',
      kw: ['map', 'map view', 'gps', 'nearby'],
      a: 'Click "Map" in the top navigation bar to explore service providers visually by city and open their gig details directly.',
      rel: ['How do I search or filter services?']
    },
    {
      id: 'use_favorites',
      cat: 'How to Use',
      q: 'How do Favorites work?',
      kw: ['favorite', 'favorites', 'favourite', 'save', 'heart', 'bookmark'],
      a: 'Tap the heart icon on any provider card to save them to your Favorites list in the side menu for quick rebooking later.',
      rel: ['How to book a service?']
    },
    {
      id: 'use_inbox',
      cat: 'How to Use',
      q: 'How do I message a provider or customer?',
      kw: ['message', 'chat', 'inbox', 'talk', 'communicate'],
      a: 'Click "Message" on a gig or booking, or open "Inbox" from the top header to chat directly about job details and timing.',
      rel: ['How to book a service?', 'How do notifications work?']
    },
    {
      id: 'use_notifications',
      cat: 'How to Use',
      q: 'How do notifications work?',
      kw: ['notification', 'notifications', 'bell', 'alert', 'alerts'],
      a: 'Click the bell icon in the header to view real-time updates on bookings, escrow payments, deliveries, refunds, and withdrawals.',
      rel: ['How do I message a provider or customer?']
    },
    {
      id: 'use_dashboard',
      cat: 'How to Use',
      q: 'What can I see in My Dashboard?',
      kw: ['dashboard', 'stats', 'analytics', 'overview', 'summary'],
      a: 'Customers can view booking and spending stats in "My Dashboard" and "My Payments". Providers see job requests, earnings, and wallet stats in Provider Mode.',
      rel: ['Where can I see my payment history?', 'Where can providers see their earnings?']
    },
    {
      id: 'use_gig_editor',
      cat: 'How to Use',
      q: 'How do I create or edit my gig?',
      kw: ['gig', 'my gig', 'edit gig', 'pause gig', 'publish gig', 'service listing'],
      a: 'Switch to Provider Mode and open "My Gig" to edit your title, category, city, price, photos, or pause/resume your listing.',
      rel: ['How do I become a Service Provider?', 'Where can providers see their earnings?']
    },
    {
      id: 'use_referral',
      cat: 'How to Use',
      q: 'How does Invite Friends / Referral work?',
      kw: ['referral', 'invite', 'friends', 'code', 'share'],
      a: 'Open "Invite Friends" from the side menu to copy your unique referral code and share DastyabPlus with others.',
      rel: ['How to use this website?']
    },

    // 4. Pricing / Payments / Escrow / Refunds / Wallet (14)
    {
      id: 'pay_pricing',
      cat: 'Payments',
      q: 'How is pricing calculated?',
      kw: ['price', 'pricing', 'cost', 'fee', 'charges', 'plan', 'subscription', 'rates', 'how much'],
      a: 'Each provider sets an upfront service rate in PKR. Your total is the service rate plus Rs 500 only if you choose Urgent Priority. Creating an account and browsing are 100% free.',
      rel: ['Is DastyabPlus free to join?', 'What payment methods are supported?']
    },
    {
      id: 'pay_free',
      cat: 'Payments',
      q: 'Is DastyabPlus free to join?',
      kw: ['free', 'free vs paid', 'membership', 'join free', 'registration fee'],
      a: 'Yes! Signing up as a customer or registering as a Service Provider is completely free with no monthly subscription fees.',
      rel: ['How is pricing calculated?', 'What is the platform commission?']
    },
    {
      id: 'pay_methods',
      cat: 'Payments',
      q: 'What payment methods are supported?',
      kw: ['payment', 'pay', 'payment method', 'methods', 'online payment', 'checkout'],
      a: 'DastyabPlus supports four Pakistani payment methods: JazzCash, Easypaisa, Bank Transfer (20+ Pakistani banks & IBAN), and Debit/Credit Card (Visa, Mastercard, PayPak).',
      rel: ['How do I pay with JazzCash or Easypaisa?', 'How do I pay via Bank Transfer?', 'How do I pay by Debit/Credit Card?']
    },
    {
      id: 'pay_jazzcash_ep',
      cat: 'Payments',
      q: 'How do I pay with JazzCash or Easypaisa?',
      kw: ['jazzcash', 'easypaisa', 'mobile wallet', '03', 'mobile number'],
      a: 'Select JazzCash or Easypaisa at checkout and enter your 11-digit Pakistani mobile number starting with 03 (e.g. 03001234567).',
      rel: ['What payment methods are supported?', 'How does Escrow work?']
    },
    {
      id: 'pay_bank',
      cat: 'Payments',
      q: 'How do I pay via Bank Transfer?',
      kw: ['bank', 'bank transfer', 'iban', 'hbl', 'ubl', 'mcb', 'meezan', 'alfalah', 'account number'],
      a: 'Select Bank Transfer, search and pick your Pakistani bank (HBL, UBL, MCB, Meezan, etc.), enter the account holder name, and provide a 24-character PK IBAN or valid domestic account number.',
      rel: ['What payment methods are supported?', 'Why am I getting a mobile or IBAN validation error?']
    },
    {
      id: 'pay_card',
      cat: 'Payments',
      q: 'How do I pay by Debit/Credit Card?',
      kw: ['card', 'credit', 'debit', 'visa', 'mastercard', 'cvv', 'expiry', 'luhn'],
      a: 'Select Debit/Credit Card and enter a valid 13–19 digit card number (Luhn-checked), cardholder name, future expiry (MM/YY), and 3–4 digit CVV. CVV is never stored.',
      rel: ['Is my card and CVV data safe?', 'Why did my payment fail?']
    },
    {
      id: 'pay_escrow',
      cat: 'Payments',
      q: 'How does Escrow work?',
      kw: ['escrow', 'hold', 'held', 'release', 'safe payment', 'protection'],
      a: 'When you pay, funds are held safely in DastyabPlus Escrow — not sent immediately. After the provider delivers the work and you approve it, funds are released to the provider.',
      rel: ['How do I approve work and release payment?', 'What happens if I forget to approve delivery?']
    },
    {
      id: 'pay_approve',
      cat: 'Payments',
      q: 'How do I approve work and release payment?',
      kw: ['approve', 'release', 'complete', 'delivered', 'release payment'],
      a: 'Once the provider marks your order Delivered, open "My Payments & Escrow" or "My Bookings" and click "Approve & Release" to release funds to their wallet.',
      rel: ['How does Escrow work?', 'What happens if I forget to approve delivery?']
    },
    {
      id: 'pay_auto_approve',
      cat: 'Payments',
      q: 'What happens if I forget to approve delivery?',
      kw: ['auto', 'auto approve', 'auto-approve', '3 days', 'days'],
      a: 'If there is no open dispute, delivered escrow orders automatically approve and release to the provider after 3 days.',
      rel: ['How do I raise a dispute?', 'How do I request a refund?']
    },
    {
      id: 'pay_history',
      cat: 'Payments',
      q: 'Where can I see my payment history and receipts?',
      kw: ['history', 'payment history', 'receipt', 'receipts', 'invoice', 'transaction id', 'txn'],
      a: 'Open "My Payments" from the side menu to view all transaction IDs, masked accounts, escrow statuses, and click "Receipt" to view or print a PDF receipt.',
      rel: ['How does Escrow work?', 'How do I request a refund?']
    },
    {
      id: 'pay_cancel_refund',
      cat: 'Payments',
      q: 'What is the cancellation and refund policy?',
      kw: ['cancel', 'cancellation', 'policy', 'forfeit'],
      a: 'Cancelling more than 48 hours before the service date gives a full refund; 24–48 hours gives a 50% refund; under 24 hours has no refund.',
      rel: ['How do I request a refund?', 'How do I raise a dispute?']
    },
    {
      id: 'pay_refund',
      cat: 'Payments',
      q: 'How do I request a refund?',
      kw: ['refund', 'money back', 'refund pending', 'refunded', 'paisay wapas'],
      a: 'Go to "My Payments", click "Request Refund" (or open Escrow details) on an active order, and enter your reason (min 10 characters). Admin reviews and approves/declines it.',
      rel: ['What is the cancellation and refund policy?', 'How do I raise a dispute?']
    },
    {
      id: 'pay_dispute',
      cat: 'Payments',
      q: 'How do I raise a dispute?',
      kw: ['dispute', 'complaint', 'issue with order', 'work not done'],
      a: 'On an In-Escrow or Delivered order, click "Dispute" and describe the issue. Escrow funds are placed On Hold until an Admin reviews and resolves the dispute.',
      rel: ['How do I request a refund?', 'How long does dispute review take?']
    },
    {
      id: 'pay_wallet',
      cat: 'Payments',
      q: 'Where can providers see their earnings and withdraw?',
      kw: ['wallet', 'earnings', 'withdraw', 'withdrawal', 'payout', 'balance', 'commission'],
      a: 'In Provider Mode, open "Earnings" or "My Wallet" from the menu to see Available Balance, Held in Escrow, Total Earned, and request withdrawals via JazzCash, Easypaisa, or Bank.',
      rel: ['How does Escrow work?', 'How do I switch between User Mode and Provider Mode?']
    },

    // 5. Privacy / Data / Security (6)
    {
      id: 'sec_privacy',
      cat: 'Security',
      q: 'How is my data and privacy protected?',
      kw: ['privacy', 'data', 'personal data', 'gdpr', 'confidential'],
      a: 'DastyabPlus protects your account with hashed passwords, CSRF tokens, server-side ownership checks, and masked payment details. Your email is never exposed publicly.',
      rel: ['Who can see my CNIC and phone number?', 'Is my card and CVV data safe?']
    },
    {
      id: 'sec_cnic',
      cat: 'Security',
      q: 'Who can see my CNIC and phone number?',
      kw: ['cnic', 'id card', 'identity', 'verification', 'phone privacy'],
      a: 'Provider CNIC photos and personal verification details are stored in a private protected folder and are visible only to you and the DastyabPlus admin team — never to customers.',
      rel: ['How is my data and privacy protected?', 'How do I become a Service Provider?']
    },
    {
      id: 'sec_card_cvv',
      cat: 'Security',
      q: 'Is my card and CVV data safe?',
      kw: ['cvv', 'card security', 'card safe', 'masked', 'credentials', 'security'],
      a: 'Yes. DastyabPlus never stores CVV codes, expiry dates, or full card/account numbers. Only masked references (like **** **** **** 4242) are saved for receipts.',
      rel: ['How do I pay by Debit/Credit Card?', 'How is my data and privacy protected?']
    },
    {
      id: 'sec_rate_limit',
      cat: 'Security',
      q: 'How does DastyabPlus protect against unauthorized logins?',
      kw: ['hack', 'brute force', 'safety', 'account safety', 'rate limit', 'secure'],
      a: 'Login and signup endpoints are protected with IP + email rate limiting, constant-time password verification, HTTP-only session cookies, and CSRF protection.',
      rel: ['Why did my login fail?', 'How do I reset my password?']
    },
    {
      id: 'sec_admin',
      cat: 'Security',
      q: 'What role does Admin play in safety?',
      kw: ['admin', 'moderation', 'approval', 'review'],
      a: 'Platform admins verify provider profiles, monitor escrow transactions, resolve customer-provider disputes, and approve refund or withdrawal requests.',
      rel: ['How do I raise a dispute?', 'How do I contact support?']
    },
    {
      id: 'sec_sql',
      cat: 'Security',
      q: 'Are transactions protected against duplicate payments?',
      kw: ['duplicate', 'double charge', 'twice', 'transaction safety'],
      a: 'Yes. Every checkout uses a one-time server confirmation token and database transaction locks so a booking cannot be paid twice.',
      rel: ['How does Escrow work?']
    },

    // 6. Errors / Troubleshooting (7)
    {
      id: 'err_login_failed',
      cat: 'Troubleshooting',
      q: 'Why did my login fail?',
      kw: ['login failed', 'wrong details', 'cant login', "can't login", 'invalid credentials', 'too many attempts'],
      a: 'Double-check your email and password. After multiple failed attempts, wait 15 minutes or use "Forgot password?" on the login page to reset it.',
      rel: ['How do I reset my password?', 'I have an account issue']
    },
    {
      id: 'err_page_loading',
      cat: 'Troubleshooting',
      q: 'Why is a page not loading or showing a server error?',
      kw: ['error', 'server error', 'not loading', 'blank', 'crash', '500', '404', 'bug', 'problem', 'masla'],
      a: 'Try refreshing the page (Ctrl+R). If running locally, make sure START-LOCAL.bat is running on http://localhost:8080/ so the PHP backend and SQLite database are active.',
      rel: ['Why is a button not working?', 'I want support']
    },
    {
      id: 'err_button',
      cat: 'Troubleshooting',
      q: 'Why is a button not working or not responding?',
      kw: ['button', 'not working', 'stuck', 'frozen', 'click', 'cache'],
      a: 'Hard-refresh your browser (Ctrl+Shift+R) to clear cached scripts, and ensure all required fields on the form have no red validation errors.',
      rel: ['Why is a page not loading or showing a server error?']
    },
    {
      id: 'err_payment_failed',
      cat: 'Troubleshooting',
      q: 'Why did my payment fail?',
      kw: ['payment failed', 'failed', 'declined', 'retry', 'unsuccessful'],
      a: 'Payments can fail due to invalid details, expired card, or declined authorization. Go to "My Payments" or "My Bookings" and click "Retry Payment" to try again.',
      rel: ['What payment methods are supported?', 'Why am I getting a mobile or IBAN validation error?']
    },
    {
      id: 'err_validation',
      cat: 'Troubleshooting',
      q: 'Why am I getting a mobile or IBAN validation error?',
      kw: ['validation', 'invalid number', 'invalid iban', 'invalid card', 'format'],
      a: 'Use 11 digits starting with 03 for JazzCash/Easypaisa, a 24-character PK IBAN (or bank-specific digits) for Bank Transfer, and a valid Luhn card number with future MM/YY.',
      rel: ['How do I pay with JazzCash or Easypaisa?', 'How do I pay via Bank Transfer?']
    },
    {
      id: 'err_upload',
      cat: 'Troubleshooting',
      q: 'Why is my image upload failing?',
      kw: ['upload', 'image', 'photo error', 'file size', 'jpg', 'png'],
      a: 'Make sure your image is JPG, PNG, or WebP and under 3 MB. If the upload still fails, try a smaller compressed photo.',
      rel: ['How do I update my profile or photo?']
    },
    {
      id: 'err_mode_toggle',
      cat: 'Troubleshooting',
      q: 'Why is the mode toggle not visible?',
      kw: ['no toggle', 'toggle missing', 'mode missing', 'cannot switch'],
      a: 'The User Mode / Provider Mode toggle in the header appears only after you complete Provider Registration (CNIC & details). Admin accounts do not have User/Provider mode.',
      rel: ['How do I become a Service Provider?', 'How do I switch between User Mode and Provider Mode?']
    },

    // 7. Contact / Support / Feedback (6)
    {
      id: 'sup_contact',
      cat: 'Support',
      q: 'I want support',
      kw: ['support', 'contact', 'help', 'customer care', 'helpline', 'reach', 'madad', 'assist'],
      a: 'You can reach DastyabPlus Support via the Inbox or email support@dastyabplus.pk. For order issues, open a Dispute or Refund Request directly from My Payments.',
      rel: ['How long does dispute review take?', 'How do I submit feedback?']
    },
    {
      id: 'sup_dispute_time',
      cat: 'Support',
      q: 'How long does dispute review take?',
      kw: ['review time', 'how long', '48 hours', 'admin response', 'resolution'],
      a: 'Our admin team typically reviews disputes, CNIC verifications, and refund requests within 12–48 hours.',
      rel: ['How do I raise a dispute?', 'I want support']
    },
    {
      id: 'sup_feedback',
      cat: 'Support',
      q: 'How do I submit feedback or report a bug?',
      kw: ['feedback', 'suggestion', 'report', 'improve', 'review platform'],
      a: 'We welcome your feedback! Send your suggestions or bug reports to support@dastyabplus.pk or message the admin team.',
      rel: ['I want support', 'How do I leave a review for a provider?']
    },
    {
      id: 'sup_review_provider',
      cat: 'Support',
      q: 'How do I leave a review for a provider?',
      kw: ['review', 'rating', 'stars', 'rate provider', 'bad review'],
      a: 'After a booking is Completed, go to "My Bookings" and click "Review" to rate your provider from 1 to 5 stars and leave a comment.',
      rel: ['How do I approve work and release payment?']
    },
    {
      id: 'sup_report_user',
      cat: 'Support',
      q: 'How do I report suspicious activity or a provider?',
      kw: ['scam', 'fraud', 'fake', 'suspicious', 'report provider'],
      a: 'If you notice suspicious behavior, do not pay outside DastyabPlus Escrow. Open a dispute on the order or contact support@dastyabplus.pk immediately.',
      rel: ['How does Escrow work?', 'I want support']
    },
    {
      id: 'sup_withdrawal_time',
      cat: 'Support',
      q: 'How long do provider withdrawals take?',
      kw: ['withdrawal time', 'payout time', 'when will i get paid', 'pending withdrawal'],
      a: 'Withdrawal requests submitted from "My Wallet" are reviewed by the admin team and typically processed within 24–48 hours.',
      rel: ['Where can providers see their earnings and withdraw?', 'I want support']
    }
  ];

  // ── Matching Helpers ───────────────────────────────────────────────────────
  function normalizeText(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^\w\s']/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function collapseRepeats(word) {
    return word.replace(/(.)\1{2,}/g, '$1$1').replace(/(.)\1$/g, '$1');
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (Math.abs(al - bl) > 2) return 99;
    const dp = Array.from({ length: al + 1 }, (_, i) => [i]);
    for (let j = 1; j <= bl; j++) dp[0][j] = j;
    for (let i = 1; i <= al; i++) {
      for (let j = 1; j <= bl; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
        }
      }
    }
    return dp[al][bl];
  }

  function isGreetingPhrase(norm) {
    if (!norm) return false;
    if (GREETING_WORDS.includes(norm)) return true;
    const collapsed = norm.split(' ').map(w => collapseRepeats(w)).join(' ');
    if (GREETING_WORDS.includes(collapsed)) return true;
    if (/^(h+i+|h+e+y+|h+e+l+o+|s+a+l+a+m+|a+o+a+)$/i.test(norm)) return true;
    return false;
  }

  function stripLeadingGreeting(norm) {
    const words = norm.split(' ');
    if (words.length <= 1) return { hasGreeting: isGreetingPhrase(norm), rest: '' };
    // Check 3-word, 2-word, 1-word greeting prefix
    for (const len of [3, 2, 1]) {
      if (words.length > len) {
        const prefix = words.slice(0, len).join(' ');
        if (isGreetingPhrase(prefix)) {
          return { hasGreeting: true, rest: words.slice(len).join(' ').trim() };
        }
      }
    }
    return { hasGreeting: false, rest: norm };
  }

  function isByePhrase(norm) {
    return BYE_WORDS.some(b => norm === b || norm.includes(b));
  }

  function matchFAQ(rawInput) {
    const norm = normalizeText(rawInput);
    if (!norm) return { type: 'fallback' };

    if (/kya\s*h+a+l\s*h+a+i|kaise\s*ho|how\s*are\s*you/.test(norm)) {
      return { type: 'howareyou' };
    }
    if (isByePhrase(norm)) {
      return { type: 'bye' };
    }
    if (isGreetingPhrase(norm)) {
      return { type: 'greeting' };
    }

    const { hasGreeting, rest } = stripLeadingGreeting(norm);
    const query = rest || norm;
    const tokens = query.split(' ').filter(Boolean);

    // 1. Exact question match
    const exactQ = FAQS.find(f => normalizeText(f.q) === query);
    if (exactQ) return { type: 'faq', faq: exactQ, prefixGreeting: hasGreeting, related: getRelated(exactQ) };

    // 2. Score every FAQ by keyword, partial, and typo-tolerant match
    const scored = [];
    for (const faq of FAQS) {
      let score = 0;
      const qNorm = normalizeText(faq.q);
      if (qNorm.includes(query) && query.length >= 3) score += 35;

      for (const kw of faq.kw) {
        const kwNorm = normalizeText(kw);
        if (query === kwNorm) {
          score += 100;
        } else if (tokens.includes(kwNorm)) {
          score += 65;
        } else if (kwNorm.includes(' ') && query.includes(kwNorm)) {
          score += 75;
        } else if (query.length >= 3 && kwNorm.includes(query)) {
          score += 30;
        } else {
          for (const tok of tokens) {
            if (tok.length < 3) continue;
            if (kwNorm === tok) { score += 60; continue; }
            if (tok.length >= 4 && !kwNorm.includes(' ')) {
              const maxDist = tok.length >= 6 ? 2 : 1;
              if (levenshtein(tok, kwNorm) <= maxDist) score += 40;
            }
          }
        }
      }

      if (score > 0) scored.push({ faq, score });
    }

    scored.sort((a, b) => b.score - a.score);
    if (scored.length > 0 && scored[0].score >= 25) {
      const best = scored[0].faq;
      const extraRel = scored.slice(1, 4).map(s => s.faq.q);
      const rel = [...new Set([...(best.rel || []), ...extraRel])].filter(q => q !== best.q).slice(0, 3);
      return { type: 'faq', faq: best, prefixGreeting: hasGreeting, related: rel };
    }

    if (hasGreeting) return { type: 'greeting' };
    return { type: 'fallback' };
  }

  function getRelated(faq) {
    return (faq.rel || []).slice(0, 3);
  }

  // ── Auth Visibility & DOM Mounting ─────────────────────────────────────────
  function isAuthPage() {
    const p = location.pathname.toLowerCase();
    return /\/pages\/(login|signup|forgot|reset|oauth-callback)/.test(p);
  }

  function isUserAuthenticated() {
    if (isAuthPage()) return false;
    const st = (typeof state !== 'undefined' && state) ? state : window.state;
    return !!(st && st.session && st.session.id);
  }

  function escHtml(s) {
    const d = document.createElement('div');
    d.textContent = String(s == null ? '' : s);
    return d.innerHTML;
  }

  function scrollToBottom() {
    const box = document.getElementById('chatbotMessages');
    if (box) {
      requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
    }
  }

  function appendUserMsg(text) {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    box.insertAdjacentHTML('beforeend', `
      <div class="chat-msg user">
        <div class="chat-msg-avatar"><i class="fas fa-user"></i></div>
        <div class="chat-msg-body"><div class="chat-bubble">${escHtml(text)}</div></div>
      </div>`);
    scrollToBottom();
  }

  function appendBotMsg(text, suggestions) {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    const chips = (suggestions && suggestions.length)
      ? `<div class="chatbot-related-wrap"><div class="chatbot-quick-chips">${suggestions.map(s => `<button type="button" class="chatbot-chip" data-q="${escHtml(s)}">${escHtml(s)}</button>`).join('')}</div></div>`
      : '';
    box.insertAdjacentHTML('beforeend', `
      <div class="chat-msg bot">
        <div class="chat-msg-avatar"><i class="fas fa-robot"></i></div>
        <div class="chat-msg-body">
          <div class="chat-bubble">${escHtml(text)}${chips}</div>
        </div>
      </div>`);
    scrollToBottom();
  }

  function handleUserQuery(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    appendUserMsg(clean);

    const res = matchFAQ(clean);
    if (res.type === 'greeting') {
      appendBotMsg(GREETING_MSG, ['How to use this website?', 'I have an account issue', 'I want support']);
      return;
    }
    if (res.type === 'howareyou') {
      appendBotMsg(HOW_ARE_YOU_MSG, ['How to use this website?', 'What payment methods are supported?', 'I want support']);
      return;
    }
    if (res.type === 'bye') {
      appendBotMsg(BYE_MSG, []);
      return;
    }
    if (res.type === 'faq') {
      const answer = res.prefixGreeting ? ('Hi! 👋 ' + res.faq.a) : res.faq.a;
      appendBotMsg(answer, res.related);
      return;
    }
    appendBotMsg(FALLBACK_MSG, ['How to use this website?', 'How to log in to my account?', 'I want support']);
  }

  function resetChat() {
    const box = document.getElementById('chatbotMessages');
    if (!box) return;
    box.innerHTML = '';
    appendBotMsg(GREETING_MSG, ['How to use this website?', 'What payment methods are supported?', 'I want support']);
  }

  function toggleChatbot(forceState) {
    if (!isUserAuthenticated()) return;
    const win = document.getElementById('chatbotWindow');
    const btn = document.getElementById('chatbotToggleBtn');
    if (!win || !btn) return;
    const next = typeof forceState === 'boolean' ? forceState : !win.classList.contains('open');
    win.classList.toggle('open', next);
    btn.classList.toggle('active', next);
    btn.setAttribute('aria-expanded', next ? 'true' : 'false');
    if (next) {
      const inp = document.getElementById('chatbotInput');
      if (inp) setTimeout(() => inp.focus(), 100);
      scrollToBottom();
    }
  }

  function initChatbot() {
    if (isAuthPage()) return;
    if (!document.getElementById('chatbotToggleBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'chatbotToggleBtn';
      btn.className = 'chatbot-float-btn';
      btn.setAttribute('aria-label', 'Need Help? Chat with DastyabPlus Assistant');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<i class="fas fa-comments bot-icon-chat" aria-hidden="true"></i><i class="fas fa-xmark bot-icon-close" aria-hidden="true"></i><span class="chatbot-badge-pulse" title="Assistant is Online"></span><span class="chatbot-tooltip">Need Help? Chat with us</span>';
      document.body.appendChild(btn);
    }

    if (!document.getElementById('chatbotWindow')) {
      const win = document.createElement('div');
      win.id = 'chatbotWindow';
      win.className = 'chatbot-window';
      win.setAttribute('role', 'dialog');
      win.setAttribute('aria-label', 'DastyabPlus Assistant');
      win.innerHTML = `
        <div class="chatbot-head">
          <div class="chatbot-head-brand">
            <div class="chatbot-head-avatar"><i class="fas fa-robot"></i><span class="avatar-online-dot"></span></div>
            <div class="chatbot-head-meta">
              <div class="chatbot-title-wrap"><h4 class="chatbot-title">DastyabPlus Assistant</h4><span class="status-indicator-badge"><span class="pulse-dot"></span>Online</span></div>
              <p class="chatbot-subtitle">Ask about accounts, bookings & payments</p>
            </div>
          </div>
          <div class="chatbot-head-actions">
            <button type="button" class="chatbot-head-btn" id="chatbotResetBtn" title="Restart conversation" aria-label="Restart Conversation"><i class="fas fa-rotate-right"></i></button>
            <button type="button" class="chatbot-head-btn" id="chatbotMinimizeBtn" title="Minimize chat" aria-label="Minimize Chat"><i class="fas fa-minus"></i></button>
            <button type="button" class="chatbot-head-btn" id="chatbotCloseBtn" title="Close chat" aria-label="Close Chat"><i class="fas fa-xmark"></i></button>
          </div>
        </div>
        <div class="chatbot-messages" id="chatbotMessages" role="log" aria-live="polite"></div>
        <form class="chatbot-input-bar" id="chatbotInputForm">
          <input type="text" id="chatbotInput" class="chatbot-input" placeholder="Type a keyword or question..." autocomplete="off" maxlength="250">
          <button type="submit" class="chatbot-send-btn" id="chatbotSendBtn" title="Send" aria-label="Send"><i class="fas fa-paper-plane"></i></button>
        </form>`;
      document.body.appendChild(win);

      document.getElementById('chatbotToggleBtn').addEventListener('click', () => toggleChatbot());
      document.getElementById('chatbotMinimizeBtn').addEventListener('click', () => toggleChatbot(false));
      document.getElementById('chatbotCloseBtn').addEventListener('click', () => toggleChatbot(false));
      document.getElementById('chatbotResetBtn').addEventListener('click', resetChat);

      document.getElementById('chatbotInputForm').addEventListener('submit', e => {
        e.preventDefault();
        const inp = document.getElementById('chatbotInput');
        if (!inp) return;
        const val = inp.value;
        inp.value = '';
        handleUserQuery(val);
      });

      document.getElementById('chatbotMessages').addEventListener('click', e => {
        const chip = e.target.closest('.chatbot-chip');
        if (chip && chip.dataset.q) handleUserQuery(chip.dataset.q);
      });

      resetChat();
    }
  }

  function syncChatbotVisibility() {
    const authed = isUserAuthenticated();
    document.body.classList.toggle('dp-chatbot-visible', authed);
    if (authed) {
      initChatbot();
    } else {
      const win = document.getElementById('chatbotWindow');
      const btn = document.getElementById('chatbotToggleBtn');
      if (win) win.classList.remove('open');
      if (btn) btn.classList.remove('active');
    }
  }

  document.addEventListener('DOMContentLoaded', syncChatbotVisibility);
  window.addEventListener('load', syncChatbotVisibility);
  window.addEventListener('hashchange', syncChatbotVisibility);

  window.DastyabChatbot = {
    open: () => { if (isUserAuthenticated()) { initChatbot(); toggleChatbot(true); } },
    close: () => toggleChatbot(false),
    syncRole: syncChatbotVisibility,
    ensureMounted: syncChatbotVisibility,
    _matchFAQ: matchFAQ,
    _faqCount: FAQS.length
  };
})();
