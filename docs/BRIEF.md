# What Bite is for, and its rules

This is the project brief as it stands after December 2026. The original asked
for authorized menu feeds only, and was on hold because none covers Taiwan. The
owner then decided that menus may be read from any public page. What changed
because of that is marked **changed**.

## The job

Bite answers **「今天吃什麼？」** with one specific dish from a nearby
restaurant that the person could eat now, within their budget. A list of
restaurants alone is not an answer; it is only a labeled fallback where no menu
is known. Nobody ever has to type in a menu. Ordinary meals, in Traditional
Chinese, NT$ and Taiwan time. Never a drink, dessert or side as a meal.

## Boundaries

- **Independent.** Its own repository, look, data and release. Nothing loads
  from Orbit Core and nothing in Orbit is changed for it.
- **Guest first.** Everything works without an account. Orbit Pass sync of
  filters and chosen meals is a later, optional addition: `src/store.ts` has
  the interface, switched off.
- **Private location.** Asked for only on a tap. The exact spot stays in memory:
  never in a URL, a log, storage, a test or a screenshot. **Changed:** there is
  no server at all, so no provider receives it. The phone asks for a square of
  about 5 km.
- **Small.** No checkout, no payments, no ordering, no admin panel. Bite links
  to the restaurant's own page.
- **Needs a separate yes:** going live, paid services, new credentials, any
  change to Orbit.

## Menus

- **Changed:** public ordering pages and chain sites are read by a scheduled
  job, whatever their terms say about it. The brief's authorized-only rule is
  gone.
- **A block is the end of it.** A refusal, a login or a bot check stops that
  source. No proxies, no solving challenges, no made-up accounts, no private app
  keys, and the reader always says it is `BiteMenuBot`.
- One request at a time per site, with a gap.
- Facts only: dish, size, price, shop, address, hours, link, date. No photos,
  descriptions, reviews, phone numbers or saved pages.
- Every source has its own off switch, and a restaurant can ask to be removed.

## Choosing and pricing

1. **Filter first:** open now, distance, budget, how you're eating, things to
   avoid. A price older than 90 days never satisfies a budget. Avoiding an
   ingredient reads the dish's name only, and says so; it is never allergy advice.
2. **Then pick:** the restaurant first, so a long menu is no likelier than a
   short one; then a dish that suits the hour and the price. A reroll never
   repeats and asks the network for nothing.
3. **Compare only like with like:** the same shop, dish and size, both prices
   from that shop, both recent. A chain's national price is labeled 官網公告價
   and never compared. The difference may be negative.
4. **Never an order total.** That needs a live quote. The item price says it
   leaves out delivery and service fees.
5. **Show the evidence:** source, date, straight-line distance, and a warning
   when a price is old or the hours are unknown.
