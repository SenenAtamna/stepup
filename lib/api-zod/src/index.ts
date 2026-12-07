export * from "./generated/api";
export * from "./generated/types";
// Orval uses *Params for both path validators and query parameter interfaces.
// Prefer the executable path schemas; query validators remain *QueryParams.
export {
  DownloadPublicDocumentExampleParams,
  GetEcologicalDocxParams,
  GetEcologicalWorkspaceParams,
  GetPrivateEcologicalWorkspaceParams,
  ListPrivateEcologicalAccessParams,
  UpdatePrivateEcologicalWorkspaceParams,
  UpdateEcologicalWorkspaceParams,
} from "./generated/api";
