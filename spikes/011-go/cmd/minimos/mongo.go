package main

import (
	"context"
	"fmt"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/dbmigrator/spikes-011-go/internal/t003report"
)

const (
	mongoModule        = "go.mongodb.org/mongo-driver/v2"
	mongoDB            = "dbm_spike"
	mongoColl          = "types"
	mongoInt64Max      = int64(9223372036854775807)
	mongoDecimalText   = "12345678901234567890.123456789"
)

// runMongo corre los casos de conexión y de fidelidad contra un MongoDB 4.0.
//
// Devuelve una línea por caso (conectar y ida y vuelta de tipos, con el driver
// v2 fijado y con el v1.17.x, que es el que declara soporte para 3.6 a 4.x).
// Efectos: crea y borra la colección dbm_spike.types del servidor de prueba.
func runMongo(ctx context.Context, t target) []t003report.Line {
	l := t003report.Line{Engine: "mongodb", Driver: "mongo-driver/v2", DriverVersion: t003report.ModuleVersion(mongoModule), Case: "connect-and-roundtrip"}
	uri := fmt.Sprintf("mongodb://%s:%d/?serverSelectionTimeoutMS=8000&directConnection=true", t.host, t.port)
	client, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err == nil {
		defer func() { _ = client.Disconnect(ctx) }()
		err = fillMongo(ctx, client, &l)
	}
	if err != nil {
		l.Error = err.Error()
	}
	return []t003report.Line{l, runMongoV1(ctx, t)}
}

// fillMongo consulta la versión del servidor y verifica la ida y vuelta de
// int64, Decimal128 y binario; completa l y devuelve el primer error.
//
// Por qué: el driver v2 sube el mínimo de servidor en cada versión; esta
// ida y vuelta falla de forma visible si el protocolo ya no es compatible.
func fillMongo(ctx context.Context, client *mongo.Client, l *t003report.Line) error {
	var info bson.M
	if err := client.Database("admin").RunCommand(ctx, bson.D{{Key: "buildInfo", Value: 1}}).Decode(&info); err != nil {
		return err
	}
	l.ServerVersion = fmt.Sprint(info["version"])
	dec, err := bson.ParseDecimal128(mongoDecimalText)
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
		D bson.Decimal128
		B []byte
	}
	if err = coll.FindOne(ctx, bson.D{}).Decode(&back); err != nil {
		return err
	}
	l.OK = back.I == mongoInt64Max && back.D.String() == dec.String() && len(back.B) == 3
	l.Detail = map[string]string{"int64": fmt.Sprint(back.I), "decimal128": back.D.String(), "wire_max": fmt.Sprint(info["maxWireVersion"])}
	return nil
}
