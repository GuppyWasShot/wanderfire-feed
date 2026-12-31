"use strict";
// Turns the form into an email in the player's own mail app. The address is
// read from the page, so it is written in one place per page.
{
const $ = (id) => document.getElementById(id);
const address = document.querySelector("a.contact").href.replace("mailto:", "");
const showOrder = () => { $("order-row").hidden = $("topic").value !== "A purchase"; };
$("topic").addEventListener("change", showOrder);
showOrder();
$("letter").addEventListener("submit", (event) => {
  event.preventDefault();
  const lines = [$("message").value.trim(), ""];
  if ($("phone").value.trim()) lines.push(`Phone: ${$("phone").value.trim()}`);
  if (!$("order-row").hidden && $("order").value.trim()) lines.push(`Order: ${$("order").value.trim()}`);
  location.href = `mailto:${address}?subject=${encodeURIComponent(`WanderFire: ${$("topic").value}`)}&body=${encodeURIComponent(lines.join("\r\n"))}`;
  $("after").hidden = false;
});
}
