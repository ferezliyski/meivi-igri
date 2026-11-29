/* Meivi games: settings of this site.
   This is the only file that differs between countries. The same app, put on another address with
   another copy of this file, is the app of another country. */
window.MEIVI = window.MEIVI || {};
MEIVI.config = {
  country: "bg",

  /* Language of the interface and of the games: the folder lang/<lang>/. */
  lang: "bg",

  /* Address of the shop, shown on the result card and in the text people share. */
  site: "meivi.bg",

  /* Which games this site offers. null = every game of the catalogue that has a text file in this
     language. Or a list of ids, for example ["couple", "date", "party"]. */
  games: null,

  /* The server of this country's games (its own Supabase project, here "meivi-igri-bg"): address and public key.
     The phones of one room talk to each other through it. While they are empty, rooms cannot be opened. */
  rooms: { url: "https://gjmqkvzfoxgihsrliqrn.supabase.co", key: "sb_publishable_1uAy7cRA_0Gxb7HwUYwDIw_Ph0Juxh8" },

  /* Sign-in and ownership. The player signs in with their account of the shop meivi.bg:
     login = the shop's sign-in page for the games,
     server = the function that keeps credits and opened games,
     shop = the address of the shop, for the small link in the card "credits for shopping" (empty = no link),
     pay = the shop's page that takes the payment for credits bought here (the player picks the number in the app
           and pays there, so every sale is an order of the shop); while it is empty nothing is sold and the app
           says "coming soon" in place of the buy button,
     price = what credits cost, in cents: the first one, the share every next one costs of the one before, and the
             least a credit may cost. The same numbers as in the shop (its theme, inc/credits.php): the shop charges
             by its own, these only show the price here, so change both together. */
  account: {
    login: "https://meivi.bg/igri-vhod/",
    server: "https://gjmqkvzfoxgihsrliqrn.supabase.co/functions/v1/igri",
    shop: "https://meivi.bg/",
    pay: "https://meivi.bg/igri/plashtane/",
    price: { first: 299, factor: 0.9, floor: 50 }
  },

  /* false = every game is open for everyone.
     true = a game opens only for a player who owns it. */
  locks: true
};
