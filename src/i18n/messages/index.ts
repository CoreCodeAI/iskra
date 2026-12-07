/**
 * All message sections. Server-only by convention: import this from server code
 * (`getDictionary`) — client components read the active locale via `useI18n()`.
 */
import meta from "./meta";
import common from "./common";
import hero from "./hero";
import models from "./models";
import api from "./api";
import video from "./video";
import pricing from "./pricing";
import features from "./features";
import business from "./business";
import faq from "./faq";
import cta from "./cta";

const messages = { meta, common, hero, models, api, video, pricing, features, business, faq, cta };
export default messages;
