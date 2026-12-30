/* -------------------------------------------------------------
   Simple Express server – acts as a thin API wrapper around the
   front‑end Store (localStorage). In the live preview the server
   code is not executed, but it is required for the “real” backend
   when you Publish. ------------------------------------------------ */
import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import Store from '../js/store.js'; // reuse the same Store logic

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: true, credentials: true }));
app.use(bodyParser.json());

/* ----------------------- Products API ----------------------- */
app.get('/api/products', (req, res) => {
  res.json(Store.getProducts());
});

app.post('/api/products', (req, res) => {
  try {
    const prod = Store.addProduct(req.body);
    res.status(201).json(prod);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.put('/api/products/:id', (req, res) => {
  try {
    const updated = { ...req.body, id: req.params.id };
    Store.updateProduct(updated);
    res.json(updated);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/* DELETE endpoint – permanent removal */
app.delete('/api/products/:id', (req, res) => {
  try {
    Store.deleteProduct(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(404).json({ error: e.message });
  }
});

/* -------------------------------------------------------------
   Other routes (auth, customers, etc.) are unchanged.
   ------------------------------------------------------------- */
app.listen(PORT, () => console.log(`Server listening on ${PORT}`));