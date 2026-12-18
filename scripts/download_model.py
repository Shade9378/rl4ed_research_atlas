from huggingface_hub import snapshot_download

snapshot_download(
    "sentence-transformers/all-MiniLM-L6-v2",
    local_dir="model",
    allow_patterns=[
        "config.json",
        "tokenizer.json",
        "tokenizer_config.json",
        "special_tokens_map.json",
        "vocab.txt",
        "modules.json",
        "sentence_bert_config.json",
        "1_Pooling/config.json",
        "model.safetensors",
    ],
)
