package main

import (
	"context"
	"fmt"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/dbmigrator/spikes-011-go/internal/t003report"
)

const mongoV1Module = "go.mongodb.org/mongo-driver"

// runMongoV1 repite la ida y vuelta de tipos con el driver oficial v1.17.x.
//
// Por qué: el v1 declara soporte desde MongoDB 3.6, y el v2 fue subiendo su
// mínimo (wire 6 en 2.0, 7 en 2.3, 8 desde 2.4). Medir ambos deja el dato.
// Efectos: crea y borra la colección dbm_spike.types del servidor de prueba.
func runMongoV1(ctx context.Context, t target) t003report.Line {
	l := t003report.Line{Engine: "mongodb", Driver: "mongo-driver/v1", DriverVersion: t003report.ModuleVersion(mongoV1Module), Case: "connect-and-roundtrip"}
	uri := fmt.Sprintf("mongodb://%s:%d/?serverSelectionTimeoutMS=8000&directConnection=true", t.host, t.port)
	client, err := mongo.Connect(ctx, options.Client().ApplyURI(uri))
	if err == nil {
		defer func() { _ = client.Disconnect(ctx) }()
		err = fillMongoV1(ctx, client, &l)
	}
	if err != nil {
		l.Error = err.Error()
	}
	return l
}

// fillMongoV1 es el equivalente v1 de fillMongo: versión del servidor e ida y
// vuelta de int64, Decimal128 y binario. Completa l y devuelve el primer error.
func fillMongoV1(ctx context.Context, client *mongo.Client, l *t003report.Line) error {
	var info bson.M
	if err := client.Database("admin").RunCommand(ctx, bson.D{{Key: "buildInfo", Value: 1}}).Decode(&info); err != nil {
		return err
	}
	l.ServerVersion = fmt.Sprint(info["version"])
	dec, err := primitive.ParseDecimal128(mongoDecimalText)
	if err != nil {
		return err
	}
	coll := client.Database(mongoDB).Collection(mongoColl)
	_ = coll.Drop(ctx)
	defer func() { _ = coll.Drop(ctx) }()
	doc := bson.D{{Key: "i", Value: mongoInt64Max}, {Key: "d", Value: dec}, {Key: "b", Value: []byte{0, 1, 2}}}
	if _, err = coll.InsertOne(ctx, doc); err != nil {
		return err
	}
	var back struct {
		I int64
		D primitive.Decimal128
		B []byte
	}
	if err = coll.FindOne(ctx, bson.D{}).Decode(&back); err != nil {
		return err
	}
	l.OK = back.I == mongoInt64Max && back.D.String() == dec.String() && len(back.B) == 3
	l.Detail = map[string]string{"int64": fmt.Sprint(back.I), "decimal128": back.D.String(), "wire_max": fmt.Sprint(info["maxWireVersion"])}
	return nil
}
