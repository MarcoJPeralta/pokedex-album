# Pokédex Album

A Pokémon TCG sticker album. There is one slot per Pokémon (National Pokédex #001–#1025). Stick in any card of that Pokémon to fill the slot. Regional forms such as Alolan Ninetales have their own slots on a separate page (`src/data/forms.json`, ids from PokeAPI). Owning several cards of the same Pokémon still fills just one slot, but every copy counts towards the collection's value.

- **Front end:** Vite + React (`src/`)
- **API:** Hono on Cloudflare Workers (`worker/`)
- **Database:** Cloudflare D1. The schema is created automatically on first request (`worker/schema.ts`).
- **Card data and images:** [TCGdex](https://tcgdex.dev). Physical cards only; TCG Pocket is excluded.
- **Prices:** Cardmarket 24-hour average in euros, from TCGdex. 1st editions and cards Cardmarket doesn't list use TCGplayer prices, converted with the ECB rate from [Frankfurter](https://frankfurter.dev). Kept in D1 for 24 hours (`worker/prices.ts`). No API keys needed.
- **Wishlist and buying:** the heart on a card adds it to the wishlist; "Buy" opens its Cardmarket page (TCGplayer if it's only listed there, or a Cardmarket search). Adding the card to the album takes it off the wishlist.
- **Sharing:** "Share my album" in the account menu creates a secret, view-only link (`/shared/<token>`) that works without an account and can be turned off.
- **Silhouettes:** PokeAPI sprites. Species names come from `src/data/species.json`, generated from PokeAPI's CSV data.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173 with a local D1 database
npm run typecheck
```

## Deploy (free tier)

```sh
npx cf auth login  # once
npm run deploy     # builds, creates the D1 database on first deploy, uploads
```

## Optional: "Continue with Google"

1. In Google Cloud Console, go to APIs & Services → Credentials → Create OAuth client ID (Web application).
2. Add the authorized redirect URI `https://<your-worker-url>/api/auth/google/callback`. For local testing, also add `http://localhost:5173/api/auth/google/callback`.
3. Set the secrets:
   ```sh
   npx cf workers secrets update GOOGLE_CLIENT_ID --worker pokedex-album
   npx cf workers secrets update GOOGLE_CLIENT_SECRET --worker pokedex-album
   ```
   For local dev, put both in `.dev.vars` instead.

The Google button appears once both secrets are set. A Google account with the same verified email as an existing email/password account is linked to it automatically. Linking removes the old password and logs out other sessions, because sign-up doesn't verify email addresses. The owner is then asked to set a password (the old one or a new one) so both ways of logging in work.
