import { Tokenizer } from "./tokenizers.min.mjs";
import * as ort from "./ort.wasm.min.mjs";

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = new URL("./", import.meta.url).href;

export async function createEncoder(read) {
  const [vocabulary, config, weights] = await Promise.all(
    ["tokenizer.json", "tokenizer_config.json", "minilm.onnx"].map(read),
  );
  const json = bytes => JSON.parse(new TextDecoder().decode(bytes));
  const tokenizer = new Tokenizer(json(vocabulary), json(config));
  const session = await ort.InferenceSession.create(weights, {executionProviders:["wasm"]});
  return async (text) => {
    const {ids} = tokenizer.encode(text, {add_special_tokens:true});
    if(ids.length>256) ids.splice(255,ids.length-256);
    const input = values => new ort.Tensor("int64",BigInt64Array.from(values,BigInt),[1,ids.length]);
    const results = await session.run({
      input_ids:input(ids),
      attention_mask:input(ids.map(()=>1)),
      token_type_ids:input(ids.map(()=>0))
    });
    const states = results.last_hidden_state;
    const vector = new Float32Array(states.dims[2]);
    for(let i=0;i<states.data.length;i++) vector[i%vector.length]+=states.data[i];
    const length = Math.hypot(...vector);
    if(vector.length!==384 || !length) throw Error("Invalid MiniLM embedding");
    return vector.map(x=>x/length);
  };
}
