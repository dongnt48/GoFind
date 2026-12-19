export const intent: Readonly<{
  greeting: 'greeting';
  search: 'search';
  newListings: 'new_listings';
}>;
export type Intent = (typeof intent)[keyof typeof intent];
