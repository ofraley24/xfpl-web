// Cloudflare Pages Function: the prediction-market chance that Man City are relegated (src/cityOdds.ts).
// One fixed upstream address and no parameters, so this is not an open proxy.
import { cityOddsResponse } from "../../src/cityOdds";

export const onRequestGet = () => cityOddsResponse();
