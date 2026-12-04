export const editableMailTypes = Object.freeze({
  order_received: 'Order received',
  order_accepted: 'Order accepted',
  order_cancelled: 'Order cancelled',
  order_completed: 'Order completed',
  quote_prepared: 'Quotation sent',
  request_artwork: 'Artwork requested',
  tracking_details: 'Dispatch and tracking',
  pickup_scheduled: 'Pickup appointment',
  delivery_confirmed: 'Delivery confirmed',
  website_project_update: 'Website project update'
});

export function mailTemplateProblem(subject, body) {
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 140 || /[\x00-\x1f\x7f]/.test(subject)) return 'Enter a subject of up to 140 characters.';
  if (typeof body !== 'string' || !body.trim() || body.length > 5000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body)) return 'Enter a message of up to 5,000 characters.';
  const subjectRest = subject.replace('{{order_number}}', '');
  const bodyRest = body.replaceAll('{{order_number}}', '').replace('{{message}}', '');
  if (/[{}]/.test(subjectRest + bodyRest) || !subject.includes('{{order_number}}') || !body.includes('{{message}}')) {
    return 'Use {{order_number}} in the subject and {{message}} once in the message. You can also use {{order_number}} in the message.';
  }
  return null;
}

export function applyMailTemplate(template, orderNumber, standardMail) {
  if (mailTemplateProblem(template?.subject, template?.body)) throw Error('Invalid email template');
  const replacements = {order_number: orderNumber, message: standardMail.text};
  const render = (value) => value.replace(/\{\{(order_number|message)\}\}/g, (_match, name) => replacements[name]);
  const subject = render(template.subject);
  if (subject.length > 240 || /[\r\n]/.test(subject)) throw Error('Invalid email subject');
  return {...standardMail, subject, text:render(template.body)};
}
