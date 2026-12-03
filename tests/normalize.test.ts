import { test } from "node:test";
import assert from "node:assert/strict";
import {
  businessIdentityKey, domainOf, formatPhone, isListingOrSocialUrl, isValidEmail, isValidPhone, normalizeCity, normalizeEmail, normalizeName, normalizePhone, normalizeUrl, similarity,
} from "../src/lib/normalize";

test("normalizePhone handles Indian formats", () => {
  assert.equal(normalizePhone("+91 98450 12345"), "919845012345");
  assert.equal(normalizePhone("098450-12345"), "919845012345");
  assert.equal(normalizePhone("9845012345"), "919845012345");
  assert.equal(normalizePhone("080 2222 3333"), "918022223333");
  assert.equal(normalizePhone(""), null);
  assert.equal(normalizePhone(null), null);
});

test("isValidPhone rejects too-short numbers", () => {
  assert.equal(isValidPhone("+91 98450 12345"), true);
  assert.equal(isValidPhone("12345"), false);
  assert.equal(isValidPhone(undefined), false);
});

test("formatPhone renders a readable Indian number", () => {
  assert.match(formatPhone("919845012345"), /^\+91 98450 12345$/);
});

test("email validation and normalisation", () => {
  assert.equal(isValidEmail("info@cityhospital.in"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(normalizeEmail("mailto:Info@CityHospital.IN?subject=Hi"), "info@cityhospital.in");
  assert.equal(normalizeEmail("bad@"), null);
});

test("normalizeUrl adds scheme and strips noise", () => {
  const u = normalizeUrl("www.cityhospital.in/");
  assert.ok(u && u.startsWith("http"), `got ${u}`);
  assert.equal(domainOf("https://www.cityhospital.in/contact"), "cityhospital.in");
  assert.equal(normalizeUrl(""), null);
});

test("listing and social URLs are never treated as official websites", () => {
  assert.equal(isListingOrSocialUrl("https://www.facebook.com/cityhospital"), true);
  assert.equal(isListingOrSocialUrl("https://www.justdial.com/Bangalore/City-Hospital"), true);
  assert.equal(isListingOrSocialUrl("https://cityhospital.in"), false);
});

test("identity key ignores case, punctuation and city aliases", () => {
  assert.equal(normalizeName("City Hospital Pvt. Ltd."), normalizeName("city hospital"));
  assert.equal(normalizeCity("Bangalore"), normalizeCity("Bengaluru"));
  assert.equal(businessIdentityKey("City Hospital", "Bangalore", "560001"), businessIdentityKey("CITY HOSPITAL PVT LTD", "Bengaluru", "560001"));
  // Same name in different pincodes = different branches
  assert.notEqual(businessIdentityKey("City Hospital", "Bengaluru", "560001"), businessIdentityKey("City Hospital", "Bengaluru", "560076"));
});

test("similarity scores near-identical names highly", () => {
  assert.ok(similarity("Sunrise Multispeciality Hospital Jayanagar", "Sunrise Multispeciality Hospital") >= 0.7);
  assert.ok(similarity("Sunrise Hospital", "Royal Orchid Hotel") < 0.2);
});
