/** What a collection API route handler gets: the collection (id or slug), an item slug path, and the request. */
export interface CollectionRouteContext {
  readonly params: { readonly contentTypeId?: string; readonly _splat?: string };
  readonly request: Request;
}
