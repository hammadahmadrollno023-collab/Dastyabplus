'use strict';
const ROLE_CONFIG = {
  user: {
    nav: [
      {view:'home',icon:'fa-house',label:'Browse'},
      {view:'map',icon:'fa-map-location-dot',label:'Map'},
      {view:'inbox',icon:'fa-inbox',label:'Inbox'},
      {view:'bookings',icon:'fa-calendar-check',label:'Bookings'},
      {view:'profile',icon:'fa-user',label:'Profile'}
    ],
    drawer: [
      {view:'home',icon:'fa-house',label:'Browse Services'},
      {view:'becomeprovider',icon:'fa-store',label:'Become a Service Provider'},
      {view:'map',icon:'fa-map-location-dot',label:'Map View'},
      {view:'inbox',icon:'fa-inbox',label:'Inbox'},
      {view:'bookings',icon:'fa-calendar-check',label:'My Bookings'},
      {view:'favorites',icon:'fa-heart',label:'Favorites'},
      {view:'payments',icon:'fa-receipt',label:'My Payments'},
      {view:'referral',icon:'fa-gift',label:'Invite Friends'},
      {view:'dashboard',icon:'fa-chart-line',label:'My Dashboard'},
      {view:'profile',icon:'fa-user-gear',label:'My Profile'},
      {view:'settings',icon:'fa-sliders',label:'Settings'},
      {view:'__logout',icon:'fa-right-from-bracket',label:'Logout'}
    ]
  },
  provider: {
    nav: [
      {view:'home',icon:'fa-gauge-high',label:'Home'},
      {view:'map',icon:'fa-map-location-dot',label:'Market'},
      {view:'jobs',icon:'fa-briefcase',label:'Jobs'},
      {view:'mygig',icon:'fa-store',label:'My Gig'},
      {view:'profile',icon:'fa-user',label:'Profile'}
    ],
    drawer: [
      {view:'home',icon:'fa-gauge-high',label:'Provider Home'},
      {view:'map',icon:'fa-map-location-dot',label:'Market Map'},
      {view:'inbox',icon:'fa-inbox',label:'Inbox'},
      {view:'jobs',icon:'fa-briefcase',label:'Job Requests'},
      {view:'mygig',icon:'fa-store',label:'My Gig'},
      {view:'providerinfo',icon:'fa-id-card',label:'Personal Info'},
      {view:'calendar',icon:'fa-calendar-days',label:'Schedule'},
      {view:'earnings',icon:'fa-sack-dollar',label:'Earnings'},
      {view:'wallet',icon:'fa-wallet',label:'My Wallet'},
      {view:'reviews',icon:'fa-star',label:'My Reviews'},
      {view:'profile',icon:'fa-user-gear',label:'My Profile'},
      {view:'settings',icon:'fa-sliders',label:'Settings'},
      {view:'__logout',icon:'fa-right-from-bracket',label:'Logout'}
    ]
  },
  admin: {
    nav: [
      {view:'home',icon:'fa-gauge-high',label:'Overview'},
      {view:'map',icon:'fa-map-location-dot',label:'Map'},
      {view:'providers',icon:'fa-store',label:'Providers'},
      {view:'providerdetails',icon:'fa-id-card',label:'Provider Info'},
      {view:'profile',icon:'fa-user',label:'Profile'}
    ],
    drawer: [
      {view:'home',icon:'fa-gauge-high',label:'Platform Overview'},
      {view:'map',icon:'fa-map-location-dot',label:'Map View'},
      {view:'inbox',icon:'fa-inbox',label:'Inbox'},
      {view:'providers',icon:'fa-store',label:'All Providers'},
      {view:'providerdetails',icon:'fa-id-card',label:'Provider Personal Details'},
      {view:'adminbookings',icon:'fa-calendar-check',label:'All Bookings'},
      {view:'transactions',icon:'fa-money-bill-transfer',label:'Transactions'},
      {view:'dashboard',icon:'fa-chart-line',label:'Analytics'},
      {view:'profile',icon:'fa-user-gear',label:'My Profile'},
      {view:'settings',icon:'fa-sliders',label:'Settings'},
      {view:'__logout',icon:'fa-right-from-bracket',label:'Logout'}
    ]
  }
};

